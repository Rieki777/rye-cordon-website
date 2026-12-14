/*
 * Plant guilds, built from what each plant does. A guild is a tree or a large
 * shrub with a ring of helpers at its foot, each with one job: feeding the
 * soil, making mulch, opening the ground with deep roots, calling pollinators,
 * covering the soil, and confusing pests. A few extras are offered but never
 * chosen for you: scent, a root crop, a vine and a mushroom.
 *
 * Everything comes from our own plant library (`plants.ts`), so every helper
 * suits the land's climate and zone. Nothing here is random: the same tree on
 * the same land always gets the same guild. Each job carries a modest, honest
 * strength word, and no job promises a harvest or a health benefit.
 *
 * Pure functions, no React and no network, so the screens and the tests share
 * them.
 */

import { dist, itemName, matureCrown, onTheLand } from "./geometry";
import { compassVector, layerOf } from "./land";
import { CLIMATE_FIRST, PLANTS, lifeAt, plantById, plantWord, suitsHere, type Plant, type PlantJob } from "./plants";
import type { ItemIn } from "./steps";
import { ROLE_KIND, type Item, type Land, type Layer, type Plan, type Point } from "./types";

/* ---------------- what a guild is made of ---------------- */

export type GuildJob = "nitrogen" | "mulch" | "deep-roots" | "pollinators" | "ground" | "pest" | "scent" | "root" | "vine" | "mushroom" | "annuals";

/** How well the claim behind a job is backed. Said to the person beside every slot. */
export type Strength = "well shown" | "widely practiced" | "tradition says";

export const STRENGTH_NOTE: Record<Strength, string> = {
  "well shown": "Many growers and trials agree on this one.",
  "widely practiced": "Many growers do this. How much it helps depends on the place.",
  "tradition says": "Handed down by growers. Worth a try, not proven.",
};

export interface GuildSlot {
  job: GuildJob;
  /** a few plain words: "Feeds the soil" */
  title: string;
  /** one plain sentence on how it helps */
  why: string;
  strength: Strength;
  /** offered, never chosen for you */
  optional: boolean;
  /** the helpers are meant for the tree's first years only, while the sun still reaches the ground: they are replanted or give way as the crown closes */
  temporary?: boolean;
  /** plant ids from our own library that suit the land, best first. No plant is a candidate in two slots. */
  candidates: string[];
  /** the plant chosen to begin with. Null for an optional slot, or when a helper for this job is already there. */
  pick: string | null;
  /** the id of a helper already standing by this tree that does this job */
  have?: string;
}

export interface Guild {
  centerId: string;
  /** "apple": the plant's own name, lowercase in a sentence */
  centerName: string;
  /** the tree's own plant id, when it is one of ours */
  plantId?: string;
  layer: Layer;
  /** meters from the trunk to the mature drip line */
  radiusM: number;
  slots: GuildSlot[];
  /** something to know before planting, when there is one */
  note?: string;
}

/** The helpers the person picked, by job. Null (or missing) is "skip this one". */
export type Picks = Partial<Record<GuildJob, string | null>>;

interface Spec {
  job: GuildJob;
  title: string;
  why: string;
  strength: Strength;
  optional: boolean;
  /** only for a tree's first years */
  temporary?: boolean;
  /** only a tree of these layers or higher up may have this slot */
  maxCenterLayer?: Layer;
  /** layers a helper of this job may come from */
  layers: Layer[];
  fits: (p: Plant, land: Land) => boolean;
  /** the order that suits this job best, before the climate's own order */
  prefer?: (p: Plant) => number;
}

const has = (job: PlantJob) => (p: Plant) => p.jobs.includes(job);

/** In the order helpers are chosen: the scarce jobs first, so a plant that does two jobs goes where it is needed most. */
const SPECS: Spec[] = [
  {
    job: "nitrogen",
    title: "Feeds the soil",
    why: "These plants team up with soil bacteria to make nitrogen, which reaches the tree when their leaves fall or I cut them back.",
    strength: "well shown",
    optional: false,
    layers: [2, 3, 5],
    fits: has("nitrogen"),
  },
  {
    job: "mulch",
    title: "Makes mulch",
    why: "Big leafy plants I can cut back a few times a year and lay around the tree as mulch.",
    strength: "widely practiced",
    optional: false,
    layers: [3, 4],
    // dandelion is a fine mulch plant, but it is better kept for the deep roots
    fits: (p) => p.jobs.includes("mulch") && p.id !== "dandelion",
  },
  {
    job: "deep-roots",
    title: "Reaches deep",
    why: "Deep roots open the soil, and growers say they bring up minerals for shallower roots to share.",
    strength: "tradition says",
    optional: false,
    layers: [4, 6],
    fits: has("deep-roots"),
    // a perennial at the tree's foot before a root crop
    prefer: (p) => (p.layer === 4 ? 0 : 1),
  },
  {
    job: "pest",
    title: "Hides plants by scent",
    why: "Strong-smelling plants that growers say mask the tree from insects that find it by scent.",
    strength: "tradition says",
    optional: false,
    layers: [3, 4, 6],
    fits: has("pest"),
  },
  {
    job: "pollinators",
    title: "Calls the pollinators",
    why: "Flowers that keep bees and other pollinators near while the tree is in blossom.",
    strength: "well shown",
    optional: false,
    layers: [3, 4, 5],
    fits: has("pollinators"),
    prefer: (p) => (p.colors.blossom ? 0 : 1),
  },
  {
    job: "ground",
    title: "Covers the ground",
    why: "A living carpet around the trunk that covers bare soil and keeps grass from crowding in.",
    strength: "well shown",
    optional: false,
    layers: [5],
    fits: has("ground"),
  },
  {
    job: "scent",
    title: "Brings scent",
    why: "Fragrance on the air by the tree, for you and for the insects.",
    strength: "widely practiced",
    optional: true,
    layers: [3, 4, 5],
    fits: has("scent"),
  },
  {
    job: "root",
    title: "A root crop",
    why: "Garlic, onions and roots can share the ground at the tree's foot and feed me from it.",
    strength: "widely practiced",
    optional: true,
    layers: [6],
    fits: (p) => p.jobs.includes("food"),
    prefer: (p) => (p.keeps ? 0 : 1),
  },
  {
    job: "vine",
    title: "A climber",
    why: "A vine for a big, established tree to carry, for flowers and fruit up in the light.",
    strength: "widely practiced",
    optional: true,
    layers: [7],
    fits: (p) => p.jobs.includes("food") && !p.jobs.includes("nitrogen"),
  },
  {
    job: "mushroom",
    title: "A mushroom",
    why: "A log or a bed in the shade at the foot, for food from wood and fallen leaves.",
    strength: "widely practiced",
    optional: true,
    layers: [8],
    fits: (p) => p.jobs.includes("food"),
  },
  {
    job: "annuals",
    title: "Annuals for the first years",
    why: "Squash, beans and greens to grow around a young tree while the sun still reaches the ground, for a few years, until the crown closes.",
    strength: "widely practiced",
    optional: true,
    temporary: true,
    maxCenterLayer: 2,
    layers: [4, 5, 6, 7],
    // food plants that are annual or biennial on this land, sun lovers first
    fits: (p, land) => p.jobs.includes("food") && lifeAt(p, land) !== "perennial" && !p.spreads,
    prefer: (p) => (p.light === "sun" ? 0 : 1),
  },
];

/** Plants that spread too hard to plant at a tree's foot. */
const TOO_KEEN = new Set(["mint"]);
export const tooKeenAtFoot = (id: string) => TOO_KEEN.has(id);

/** The six jobs every guild fills, with the words and the strength the land designer shows. Shared with the gift page's Guild Builder game. */
export const CORE_GUILD_JOBS = SPECS.filter((s) => !s.optional).map(({ job, title, why, strength, layers }) => ({ job, title, why, strength, layers }));

/** Jobs a tree's ring should keep for years, so a perennial helper comes before an annual one. */
const PERENNIAL_FIRST = new Set<GuildJob>(["nitrogen", "mulch", "deep-roots", "pest", "pollinators", "ground", "scent"]);

/* ---------------- who can have a guild ---------------- */

/** Whether an item is a tree or a large shrub that can stand in the middle of a guild. A row or a grove has no single middle. */
export function isGuildCenter(item: Item): boolean {
  if (ROLE_KIND[item.role] !== "plant") return false;
  if (!item.at || item.row || item.area) return false;
  const layer = layerOf(item);
  if (!layer || layer > 3) return false;
  if (layer === 3 && matureCrown(item) < 1.5) return false;
  return true;
}

/** A plant from the open library (Permapeople.org). Our guild rules only know our own plants. */
export const isOpenLibrary = (item: Pick<Item, "plantId">) => !!item.plantId?.startsWith("pp-");

const suits = (p: Plant, land: Land) => suitsHere(p, land);

/** The tree's drip line: half its mature crown, in meters. */
const dripRadius = (center: Item) => Math.max(0.3, matureCrown(center) / 2);

/* ---------------- choosing the helpers ---------------- */

/**
 * The guild for a tree or large shrub on this land, or null when it has none
 * (a row, a grove, a small plant, a plant from the open library, or a tree
 * with no place). `opts.items` lets it see the helpers already standing by the
 * tree, so a job that is done is not offered again.
 */
export function guildFor(center: Item, land: Land, opts: { items?: readonly Item[] } = {}): Guild | null {
  if (!isGuildCenter(center) || isOpenLibrary(center)) return null;
  const layer = layerOf(center) as Layer;
  const own = plantById(center.plantId);
  const R = dripRadius(center);
  const first = CLIMATE_FIRST[land.climate];
  const rank = (p: Plant) => {
    const i = first.indexOf(p.id);
    return i < 0 ? 1000 + PLANTS.indexOf(p) : i;
  };
  const listed = new Set(own?.companions ?? []);
  const standing = (opts.items ?? []).filter((i) => i.companionOf === center.id);

  const used = new Set<string>(own ? [own.id] : []);
  const claimed = new Set<string>();
  const slots: GuildSlot[] = [];
  for (const spec of SPECS) {
    // a big tree is a fine place for a vine, a small one is not
    if (spec.job === "vine" && layer > 1) continue;
    // a tree that fixes nitrogen itself does not need a neighbor to do it
    if (spec.job === "nitrogen" && own?.jobs.includes("nitrogen")) continue;
    // the annuals for the first years are for a tree, not a shrub
    if (spec.maxCenterLayer && layer > spec.maxCenterLayer) continue;
    // a sprawling squash may cover a little more ground than a ring helper
    const crownCap = spec.temporary ? 3.2 : Math.max(1.2, R * 2);
    const pool = PLANTS.filter(
      (p) =>
        !used.has(p.id) &&
        !TOO_KEEN.has(p.id) &&
        spec.layers.includes(p.layer) &&
        p.layer > layer &&
        spec.fits(p, land) &&
        suits(p, land) &&
        p.crownM <= crownCap &&
        !(own?.partnerGroup && p.partnerGroup === own.partnerGroup),
    );
    // the plants the tree already lists as companions first, then a perennial before an annual, then lower layers, then the climate's own order
    pool.sort((a, b) => {
      const ca = listed.has(a.id) ? 0 : 1;
      const cb = listed.has(b.id) ? 0 : 1;
      if (ca !== cb) return ca - cb;
      if (PERENNIAL_FIRST.has(spec.job)) {
        const la = lifeAt(a, land) === "perennial" ? 0 : 1;
        const lb = lifeAt(b, land) === "perennial" ? 0 : 1;
        if (la !== lb) return la - lb;
      }
      const pa = spec.prefer?.(a) ?? 0;
      const pb = spec.prefer?.(b) ?? 0;
      if (pa !== pb) return pa - pb;
      const sa = a.layer <= 2 ? 1 : 0;
      const sb = b.layer <= 2 ? 1 : 0;
      if (sa !== sb) return sa - sb;
      return rank(a) - rank(b) || PLANTS.indexOf(a) - PLANTS.indexOf(b);
    });
    const candidates = pool.slice(0, 3).map((p) => p.id);
    if (!candidates.length) continue;
    for (const id of candidates) used.add(id);
    // a helper already standing here that does this job
    const there = standing.find((s) => {
      if (claimed.has(s.id)) return false;
      const sp = plantById(s.plantId);
      return !!sp && (candidates.includes(sp.id) || (spec.fits(sp, land) && spec.layers.includes(sp.layer)));
    });
    if (there) claimed.add(there.id);
    slots.push({
      job: spec.job,
      title: spec.title,
      why: spec.why,
      strength: spec.strength,
      optional: spec.optional,
      ...(spec.temporary ? { temporary: true } : {}),
      candidates,
      pick: spec.optional || there ? null : candidates[0],
      ...(there ? { have: there.id } : {}),
    });
  }
  if (!slots.length) return null;
  // show the jobs in a steady order: the core six, then the extras
  const order: GuildJob[] = ["nitrogen", "mulch", "deep-roots", "pollinators", "ground", "pest", "scent", "root", "vine", "mushroom", "annuals"];
  slots.sort((a, b) => order.indexOf(a.job) - order.indexOf(b.job));
  return {
    centerId: center.id,
    centerName: own ? plantWord(own) : itemName(center).toLowerCase(),
    ...(own ? { plantId: own.id } : {}),
    layer,
    radiusM: Math.round(R * 10) / 10,
    slots,
    ...(own?.id === "walnut" ? { note: "Walnut roots give off a natural substance that some plants dislike. Ask a local nursery which helpers do well near one." } : {}),
  };
}

/** The picks a guild starts with. */
export function defaultPicks(guild: Guild): Picks {
  const out: Picks = {};
  for (const s of guild.slots) out[s.job] = s.pick;
  return out;
}

/**
 * The picks from the guild a person saved last time, for the same kind of
 * tree. A saved helper that no longer suits this land is dropped and the
 * slot keeps its own pick. Returns how many came from the saved guild.
 */
export function applyStamp(guild: Guild, stamp: Picks | null | undefined): { picks: Picks; used: number } {
  const picks = defaultPicks(guild);
  if (!stamp) return { picks, used: 0 };
  let used = 0;
  for (const s of guild.slots) {
    if (s.have || !(s.job in stamp)) continue;
    const v = stamp[s.job];
    if (v === null) {
      picks[s.job] = null;
      used++;
    } else if (typeof v === "string" && s.candidates.includes(v)) {
      picks[s.job] = v;
      used++;
    }
  }
  return { picks, used };
}

/** The picks a stamp should keep: only slots the person could change. */
export function stampOf(guild: Guild, picks: Picks): Picks {
  const out: Picks = {};
  for (const s of guild.slots) if (!s.have) out[s.job] = picks[s.job] ?? null;
  return out;
}

/** How many helpers are picked. */
export const pickedCount = (guild: Guild, picks: Picks) => guild.slots.filter((s) => !s.have && picks[s.job] && s.candidates.includes(picks[s.job] as string)).length;

/* ---------------- laying the ring out ---------------- */

const r1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const NUM_WORD = ["no", "one", "two", "three", "four", "five", "six"];

interface Placed {
  plant: Plant;
  job: GuildJob;
}

/**
 * The helpers laid out around the tree, as items ready for one `item.addMany`.
 * They stand in a ring inside the mature drip line, the nitrogen fixer on the
 * sunny side, the ground cover as a patch around the trunk. Each is a food
 * forest plant with `companionOf` set to the tree, planted in a later season
 * and not offered as a gift. A pick that is not one of the slot's candidates
 * is ignored.
 */
export function guildItems(guild: Guild, picks: Picks, center: Item, land: Land): ItemIn[] {
  if (!center.at) return [];
  const at = center.at;
  const R = dripRadius(center);
  const placed: Placed[] = [];
  for (const s of guild.slots) {
    const id = s.have ? null : picks[s.job];
    const p = id && s.candidates.includes(id) ? plantById(id) : undefined;
    if (p) placed.push({ plant: p, job: s.job });
  }
  if (!placed.length) return [];

  const centerWord = guild.centerName;
  const trim = (s: string) => (s.length > 120 ? s.slice(0, 120).trim() : s);
  const base = (p: Plant) => ({
    role: "layer-plant" as const,
    plantId: p.id,
    layer: p.layer,
    when: "later" as const,
    size: p.bareRoot ? ("bare-root" as const) : ("potted" as const),
    gift: { open: false },
    companionOf: center.id,
  });
  const out: ItemIn[] = [];

  // the ground cover is a patch around the trunk, small enough to sit under the crown
  const ground = placed.find((x) => x.job === "ground");
  if (ground) {
    let side = clamp(R * 0.9, 1.2, 4);
    const corners = (s: number) => [
      { x: at.x - s / 2, y: at.y - s / 2 },
      { x: at.x + s / 2, y: at.y - s / 2 },
      { x: at.x + s / 2, y: at.y + s / 2 },
      { x: at.x - s / 2, y: at.y + s / 2 },
    ];
    while (side > 1 && !corners(side).every((c) => onTheLand(land, { x: r1(c.x), y: r1(c.y) }))) side = Math.max(1, side - 0.4);
    const sp = Math.max(0.15, ground.plant.spacingM);
    out.push({
      ...base(ground.plant),
      label: trim(`the ${plantWord(ground.plant)} around the ${centerWord}`),
      at: { x: r1(at.x), y: r1(at.y) },
      area: { w: r1(side), h: r1(side) },
      qty: clamp(Math.round(((side * side) / (sp * sp)) * 0.5), 3, 36),
    });
  }

  // the rest stand in a ring
  const ring = placed.filter((x) => x.job !== "ground");
  const n = ring.length;
  if (n) {
    const sunWord = land.hemisphere === "N" ? "S" : "N";
    const sun = compassVector(sunWord, land.upIs);
    const sunAngle = Math.atan2(sun.y, sun.x);
    // far enough out that neighbors do not sit on each other, never past the drip line
    const crowns = ring.map((x) => x.plant.crownM);
    const biggest = Math.max(...crowns);
    const need = n > 1 ? (biggest * 0.5) / (2 * Math.sin(Math.PI / n)) : 0;
    const rho0 = clamp(Math.max(R * 0.62, need), 0.5, Math.min(R * 0.9, 5));
    const taken: Point[] = [];
    const rp = (p: Point): Point => ({ x: r1(p.x), y: r1(p.y) });
    const free = (p: Point) => onTheLand(land, rp(p)) && taken.every((t) => dist(t, p) >= 0.4);
    const spot = (angle: number) => {
      // look for an open place near the wished angle, turning a little each time, then a little closer in
      for (const shrink of [1, 0.75, 0.5]) {
        const rho = Math.max(0.4, rho0 * shrink);
        for (let k = 0; k <= 24; k++) {
          const turn = k === 0 ? 0 : (Math.ceil(k / 2) * (Math.PI / 12)) * (k % 2 ? 1 : -1);
          const p = { x: at.x + Math.cos(angle + turn) * rho, y: at.y + Math.sin(angle + turn) * rho };
          if (free(p)) return { p, angle: angle + turn, rho };
        }
      }
      const rho = rho0;
      return { p: { x: at.x + Math.cos(angle) * rho, y: at.y + Math.sin(angle) * rho }, angle, rho };
    };
    ring.forEach((x, i) => {
      const where = spot(sunAngle + (i * 2 * Math.PI) / n);
      taken.push(where.p);
      const pl = x.plant;
      const common = base(pl);
      const point = { x: r1(where.p.x), y: r1(where.p.y) };
      // a small clump of herbs lies along the ring as a short row of three
      if (pl.layer !== 5 && pl.layer !== 7 && pl.layer !== 8 && pl.crownM <= 1.2 && R >= 2) {
        const gap = Math.max(0.2, pl.spacingM);
        const half = Math.min(gap, Math.sqrt(Math.max(0, R * R - where.rho * where.rho)));
        const t = { x: -Math.sin(where.angle), y: Math.cos(where.angle) };
        const a = { x: where.p.x - t.x * half, y: where.p.y - t.y * half };
        const b = { x: where.p.x + t.x * half, y: where.p.y + t.y * half };
        if (half >= gap * 0.9 && onTheLand(land, rp(a)) && onTheLand(land, rp(b))) {
          out.push({
            ...common,
            label: trim(`the ${plantWord(pl)} by the ${centerWord}`),
            at: { x: r1(a.x), y: r1(a.y) },
            row: { x: r1(b.x), y: r1(b.y) },
            qty: 3,
          });
          return;
        }
      }
      // a low carpet in the ring (clover on the sunny side) is a small patch
      if (pl.layer === 5) {
        const side = 1.2;
        const sp = Math.max(0.15, pl.spacingM);
        out.push({
          ...common,
          label: trim(`the ${plantWord(pl)} by the ${centerWord}`),
          at: point,
          area: { w: side, h: side },
          qty: clamp(Math.round(((side * side) / (sp * sp)) * 0.5), 3, 20),
        });
        return;
      }
      out.push({ ...common, label: trim(`the ${plantWord(pl)} by the ${centerWord}`), at: point, qty: 1 });
    });
  }
  return out;
}

/* ---------------- the quiet nudge ---------------- */

export interface GuildGap {
  itemId: string;
  text: string;
}

/**
 * For each tree or large shrub with no helpers yet, one gentle line, at most
 * three of them. Food trees come first, then the rest, each in the order the
 * plan lists them.
 */
export function guildGaps(plan: Plan, land: Land): GuildGap[] {
  // a tree has company when something is tied to it, or another plant already stands under its crown
  const company = (i: Item) => plan.items.some((o) => o.companionOf === i.id || (o.id !== i.id && ROLE_KIND[o.role] === "plant" && !!o.at && !!i.at && dist(o.at, i.at) <= dripRadius(i)));
  const alone = plan.items.filter((i) => isGuildCenter(i) && !isOpenLibrary(i) && !company(i) && guildFor(i, land));
  const food = (i: Item) => (plantById(i.plantId)?.harvest.length ? 0 : 1);
  const sorted = alone.map((i, k) => ({ i, k })).sort((a, b) => food(a.i) - food(b.i) || a.k - b.k);
  return sorted.slice(0, 3).map(({ i }) => ({ itemId: i.id, text: `${cap(i.label)} stands on its own. A ring of helpers could keep it company.` }));
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** How many helpers stand beside a tree already. */
export const helpersOf = (plan: Plan, id: string) => plan.items.filter((i) => i.companionOf === id);

/** "three", "four": for a line about how many helpers a guild has. */
export const countWord = (n: number) => NUM_WORD[n] ?? String(n);

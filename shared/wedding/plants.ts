/*
 * The plant library: about 240 plants, picked by role first and climate second,
 * and filed by the nine layers of a food forest (every layer has at least four
 * plants in every climate, and every climate has at least thirty annual or
 * biennial food plants among its herbs, ground covers, roots and vines, since a
 * household really grows them). We lean toward food that grows like a forest, a
 * meadow or a savanna, so the annuals are meant to be mixed in among trees and
 * perennials, not set out alone in rows.
 * "The great family tree" is Siberian cedar in the cold north, oak or cedar of
 * Lebanon in temperate places, olive or carob around the Mediterranean, ceiba
 * or mango in the tropics. Every figure is a mainstream horticultural one
 * (USDA hardiness zones, mature size of a normal tree on its own roots or a
 * standard rootstock). Where a number is a cautious middle, the line says
 * "unsure". No varieties are named: a gift card says "ask a local nursery".
 * The `Plant` shape and the `plantById` / `PLANTS` exports are the contract.
 */

import type { Climate, ItemRole, Layer, Season } from "./types";

export interface Plant {
  id: string;
  /** common name, sentence case: "Siberian cedar" */
  name: string;
  latin?: string;
  /** the roles on the land this plant can fill */
  roles: ItemRole[];
  climates: Climate[];
  /** hardiness zones it suits, coldest to warmest */
  zones: [number, number];
  /** at maturity */
  heightM: number;
  crownM: number;
  /** how fast it reaches that size */
  growth: "slow" | "medium" | "fast";
  /** planting distance to its neighbors */
  spacingM: number;
  /** needs a different variety or a second plant nearby to fruit */
  needsPartner: boolean;
  /** plants that can pollinate each other share a group: "apple", "pear" */
  partnerGroup?: string;
  /** plant ids that do well at its feet */
  companions: string[];
  /** sold and planted bare root while dormant */
  bareRoot: boolean;
  evergreen: boolean;
  colors: {
    /** summer leaf, a hex color */
    leaf: string;
    autumn?: string;
    blossom?: string;
    blossomSeason?: Season;
    fruit?: string;
    fruitSeason?: Season;
  };
  /** one plain line for the gift card */
  care: string;
  /** which of the nine food forest layers it belongs to (see LAYERS in types.ts) */
  layer: Layer;
  /** the work it does on the land, in mainstream gardening terms */
  jobs: PlantJob[];
  /** the seasons it gives food; empty when it gives none */
  harvest: Season[];
  /** its food stores through a winter without a freezer: nuts, apples, squash, roots, dried beans, garlic */
  keeps: boolean;
  /**
   * How long it lives, by mainstream horticulture: "annual" (one season),
   * "biennial" (two, or grown for its first year) or "perennial". A crop that is
   * always planted fresh each year is filed by how it is grown (potato, garlic).
   * A plant that lives on only where it never freezes, and is grown as an annual
   * elsewhere (tomato, pepper, sweet potato, basil), is a perennial with
   * `annualBelowZone` set.
   */
  life: Life;
  /** a perennial of the warm zones that is grown as an annual in any zone colder than this one */
  annualBelowZone?: number;
  /** the botanical family, found from the first word of its Latin name: "Rosaceae" */
  family: string;
  /** "sun" wants most of the day in the open; "part" still does well with a few hours of shade */
  light: "sun" | "part";
  /** it spreads by its roots or seed hard enough to take over a small patch, so a mixed garden leaves it out */
  spreads?: boolean;
  /** the heavenly body it is given to, and by whom: a story in the books, or else an old English herbal (see STORY and RULES) */
  ruling?: RulingId;
  ruledIn?: RulingFrom;
}

/** Who gives a plant to its body: the story added to Book 1 in 2021, or Culpeper's herbal. */
export type RulingFrom = "story" | "herbal";

/** The bodies plants are given to: the seven that the people of the herbal's time saw moving in the sky. */
export type RulingId = "sun" | "moon" | "mercury" | "venus" | "mars" | "jupiter" | "saturn";

export type Life = "annual" | "biennial" | "perennial";

/** Where a land's zone is unknown, the zone to guess from its climate. */
export const DEFAULT_ZONE: Record<Climate, number> = { cold: 4, temperate: 6, mediterranean: 9, subtropical: 9, tropical: 12, arid: 9 };

/** The land's own zone, or the one its climate suggests when it has none. */
export const zoneHere = (land: { climate: Climate; zone?: number }): number => land.zone ?? DEFAULT_ZONE[land.climate];

/**
 * Whether a plant suits this land: its climate is one of the plant's, and the
 * land's zone (or its climate's usual zone, when the land has none) is inside
 * the plant's zones. The one test every suggestion uses, so a temperate land
 * with no zone is not offered tea or malabar spinach, which want zone 7 and up.
 */
export function suitsHere(p: Pick<Plant, "climates" | "zones">, land: { climate: Climate; zone?: number }): boolean {
  const z = zoneHere(land);
  return p.climates.includes(land.climate) && p.zones[0] <= z && z <= p.zones[1];
}

/** The land with its zone filled in from its climate when it has none, for helpers that only check a zone they are given. */
export const withZone = <L extends { climate: Climate; zone?: number }>(land: L): L => (land.zone != null ? land : { ...land, zone: DEFAULT_ZONE[land.climate] });

/** How a plant lives where this land is: a tender perennial is an annual in a zone colder than its own. */
export function lifeAt(p: Pick<Plant, "life" | "annualBelowZone">, land: { climate: Climate; zone?: number }): Life {
  if (p.life === "perennial" && p.annualBelowZone != null && (land.zone ?? DEFAULT_ZONE[land.climate]) < p.annualBelowZone) return "annual";
  return p.life;
}

/**
 * What a plant does on the land. "nitrogen" is for real nitrogen fixers only.
 * "deep-roots" is for taprooted plants that open the soil. "scent" is for
 * plants grown for fragrance on the air. "wildlife" is for plants that feed or
 * shelter birds and insects.
 */
export type PlantJob = "food" | "nitrogen" | "mulch" | "pollinators" | "ground" | "pest" | "deep-roots" | "medicine" | "scent" | "windbreak" | "wildlife";

export const PLANT_JOBS: PlantJob[] = ["food", "nitrogen", "mulch", "pollinators", "ground", "pest", "deep-roots", "medicine", "scent", "windbreak", "wildlife"];

/** A plant as first written, before the food forest fields were added to it. */
type CorePlant = Omit<Plant, "layer" | "jobs" | "harvest" | "keeps" | "life" | "annualBelowZone" | "family" | "light" | "spreads">;

const BARE = "Keep the roots wrapped in damp burlap or moss until it is in the ground.";
const POT = "Plant it with its soil and water it well. Keep it watered through its first two summers.";
const PAIR = "Bring a different variety than its neighbor so both can fruit.";
const FAMILY = ["wild-strawberry", "comfrey", "chives"];

const CORE: CorePlant[] = [
  /* ---- great and family trees of the cold and temperate north ---- */
  { id: "siberian-cedar", name: "Siberian cedar", latin: "Pinus sibirica", roles: ["family-tree", "great-tree"], climates: ["cold", "temperate"], zones: [1, 6], heightM: 35, crownM: 10, growth: "slow", spacingM: 8, needsPartner: false, companions: FAMILY, bareRoot: false, evergreen: true, colors: { leaf: "#2f5236" }, care: "Plant it with its soil and keep it watered through its first two summers. It grows slowly and lives for centuries." },
  { id: "oak", name: "Oak", latin: "Quercus robur", roles: ["great-tree", "family-tree"], climates: ["cold", "temperate"], zones: [4, 8], heightM: 30, crownM: 20, growth: "slow", spacingM: 12, needsPartner: false, companions: FAMILY, bareRoot: true, evergreen: false, colors: { leaf: "#4f7a3a", autumn: "#a8742e" }, care: "Keep the roots damp until it is in the ground." }, // unsure: sources give zone 3 to 5 for the cold edge, so 4 is the cautious middle
  { id: "elm", name: "Elm", latin: "Ulmus laevis", roles: ["great-tree", "family-tree"], climates: ["temperate"], zones: [5, 7], heightM: 25, crownM: 15, growth: "medium", spacingM: 10, needsPartner: false, companions: FAMILY, bareRoot: true, evergreen: false, colors: { leaf: "#5f8a42", autumn: "#cdb046" }, care: "Ask the nursery for a European white elm. Keep the roots damp until it is in the ground." }, // unsure: zones 4 to 7 in some lists, 5 to 7 in others. European white elm is chosen over other elms because it is less hurt by elm disease; ask a local nursery.
  { id: "maple", name: "Sugar maple", latin: "Acer saccharum", roles: ["great-tree", "family-tree"], climates: ["cold", "temperate"], zones: [4, 7], heightM: 25, crownM: 15, growth: "slow", spacingM: 11, needsPartner: false, companions: FAMILY, bareRoot: true, evergreen: false, colors: { leaf: "#5f8a42", autumn: "#d0792b" }, care: "Keep the roots damp until it is in the ground." }, // unsure: zones 3 to 8 in some lists, 4 to 7 is the cautious middle
  { id: "linden", name: "Linden", latin: "Tilia cordata", roles: ["great-tree", "family-tree"], climates: ["cold", "temperate"], zones: [3, 7], heightM: 25, crownM: 12, growth: "medium", spacingM: 9, needsPartner: false, companions: FAMILY, bareRoot: true, evergreen: false, colors: { leaf: "#5f8a42", autumn: "#d9b446", blossom: "#e6dfa0", blossomSeason: "summer" }, care: "Keep the roots damp until it is in the ground." },
  { id: "birch", name: "Birch", latin: "Betula pendula", roles: ["fence-tree", "great-tree"], climates: ["cold", "temperate"], zones: [2, 7], heightM: 20, crownM: 8, growth: "fast", spacingM: 3, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#6f9440", autumn: "#d9a23a" }, care: "Keep the roots damp until it is in the ground." },
  { id: "walnut", name: "Walnut", latin: "Juglans regia", roles: ["great-tree", "family-tree", "orchard"], climates: ["temperate", "mediterranean"], zones: [5, 9], heightM: 20, crownM: 18, growth: "medium", spacingM: 12, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#5f8a42", autumn: "#c9a43a", fruit: "#8a6a3a", fruitSeason: "autumn" }, care: "Plant it young. It sends down one deep root, so give it a deep hole." },

  /* ---- fence trees of the cold and temperate north ---- */
  { id: "rowan", name: "Rowan", latin: "Sorbus aucuparia", roles: ["fence-tree"], climates: ["cold", "temperate"], zones: [3, 6], heightM: 12, crownM: 6, growth: "medium", spacingM: 4, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#5f8a42", autumn: "#c44a2c", blossom: "#f2ead8", blossomSeason: "spring", fruit: "#d1502f", fruitSeason: "autumn" }, care: "Keep the roots damp until it is in the ground." },
  { id: "hawthorn", name: "Hawthorn", latin: "Crataegus laevigata", roles: ["fence-tree", "fence-shrub"], climates: ["cold", "temperate"], zones: [5, 7], heightM: 7, crownM: 5, growth: "medium", spacingM: 2.5, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#5a8340", autumn: "#b8562f", blossom: "#f5e8e8", blossomSeason: "spring", fruit: "#b03a2e", fruitSeason: "autumn" }, care: "Keep the roots damp until it is in the ground. It has thorns, so wear gloves." }, // unsure: midland hawthorn is listed for zones 4 to 8; 5 to 7 is the cautious middle
  { id: "bird-cherry", name: "Bird cherry", latin: "Prunus padus", roles: ["fence-tree"], climates: ["cold", "temperate"], zones: [3, 6], heightM: 12, crownM: 8, growth: "fast", spacingM: 4, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#5f8a42", autumn: "#d9a23a", blossom: "#f4f1ea", blossomSeason: "spring", fruit: "#3a2a2a", fruitSeason: "summer" }, care: "Keep the roots damp until it is in the ground. Ask a local nursery whether it is welcome near you." }, // unsure: the books name it, but it spreads on its own in parts of Alaska and the northern United States, so the care line sends the guest to a local nursery
  { id: "alder", name: "Gray alder", latin: "Alnus incana", roles: ["fence-tree"], climates: ["cold", "temperate"], zones: [3, 6], heightM: 15, crownM: 8, growth: "fast", spacingM: 3, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#5d7f4a", autumn: "#a8a04a" }, care: "Keep the roots damp until it is in the ground. It feeds the soil around it." }, // unsure: zones 2 to 6 in some lists, 3 to 6 is the cautious middle
  { id: "italian-alder", name: "Italian alder", latin: "Alnus cordata", roles: ["fence-tree"], climates: ["temperate", "mediterranean"], zones: [6, 9], heightM: 20, crownM: 8, growth: "fast", spacingM: 4, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#4f7a3a", autumn: "#9a9a4a" }, care: "Keep the roots damp until it is in the ground. It feeds the soil around it." }, // unsure: zones 5 to 9 and 6 to 9 both appear; 6 to 9 chosen

  /* ---- shrubs and berries of the cold and temperate north ---- */
  { id: "raspberry", name: "Raspberry", latin: "Rubus idaeus", roles: ["fence-shrub", "berry"], climates: ["cold", "temperate"], zones: [3, 8], heightM: 1.8, crownM: 1, growth: "fast", spacingM: 0.6, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#6f9440", fruit: "#8e3b5a", fruitSeason: "summer" }, care: "Bring canes with roots, wrapped damp." },
  { id: "gooseberry", name: "Gooseberry", latin: "Ribes uva-crispa", roles: ["fence-shrub", "berry"], climates: ["cold", "temperate"], zones: [3, 8], heightM: 1.2, crownM: 1.5, growth: "medium", spacingM: 1.2, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#5f8a42", fruit: "#b7b865", fruitSeason: "summer" }, care: "Keep the roots damp until it is in the ground. It has thorns, so wear gloves." },
  { id: "currant", name: "Currant", latin: "Ribes rubrum", roles: ["fence-shrub", "berry"], climates: ["cold", "temperate"], zones: [3, 7], heightM: 1.5, crownM: 1.5, growth: "medium", spacingM: 1.2, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#5f8a42", fruit: "#b32d3a", fruitSeason: "summer" }, care: "Keep the roots damp until it is in the ground. Some regions limit currants, so ask a local nursery." }, // unsure: a few places restrict currants and gooseberries because of a pine disease, so the care line says to ask
  { id: "lilac", name: "Lilac", latin: "Syringa vulgaris", roles: ["fence-shrub"], climates: ["cold", "temperate"], zones: [3, 7], heightM: 4, crownM: 3, growth: "medium", spacingM: 1.5, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#6f9440", blossom: "#b49ac9", blossomSeason: "spring" }, care: "Keep the roots damp until it is in the ground." },
  { id: "serviceberry", name: "Serviceberry", latin: "Amelanchier alnifolia", roles: ["fence-shrub", "berry"], climates: ["cold", "temperate"], zones: [3, 6], heightM: 4, crownM: 3, growth: "medium", spacingM: 2, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#5f8a42", autumn: "#c9693a", blossom: "#f5f1e8", blossomSeason: "spring", fruit: "#4a3a5a", fruitSeason: "summer" }, care: "Keep the roots damp until it is in the ground." }, // unsure: Saskatoon type; zones 2 to 7 in some lists, 3 to 6 is the cautious middle
  { id: "blueberry", name: "Blueberry", latin: "Vaccinium corymbosum", roles: ["berry", "fence-shrub"], climates: ["cold", "temperate"], zones: [4, 7], heightM: 1.8, crownM: 1.5, growth: "medium", spacingM: 1.5, needsPartner: true, partnerGroup: "blueberry", companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#5a8340", autumn: "#b8402f", blossom: "#f5ece8", blossomSeason: "spring", fruit: "#3f4a7a", fruitSeason: "summer" }, care: "It wants acid soil. Bring a different variety than its neighbor so both can fruit." },
  { id: "hazel", name: "Hazel", latin: "Corylus avellana", roles: ["fence-shrub", "orchard"], climates: ["cold", "temperate"], zones: [4, 8], heightM: 5, crownM: 4, growth: "medium", spacingM: 2.5, needsPartner: true, partnerGroup: "hazel", companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#5f8a42", autumn: "#d9b446", blossom: "#c9b458", blossomSeason: "winter", fruit: "#a8743a", fruitSeason: "autumn" }, care: "Plant at least two, since a hazel needs a second plant nearby for its nuts. Keep the roots damp until planting." },
  { id: "sea-buckthorn", name: "Sea buckthorn", latin: "Hippophae rhamnoides", roles: ["fence-shrub", "berry", "companion"], climates: ["cold", "temperate"], zones: [3, 7], heightM: 4, crownM: 3, growth: "medium", spacingM: 2, needsPartner: true, partnerGroup: "sea-buckthorn", companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#8a9a6a", fruit: "#e08a2a", fruitSeason: "autumn" }, care: "It needs a male plant for every few females, so ask the nursery. It feeds the soil around it and has thorns." }, // unsure: spreads by suckers and is on a few regional watch lists, so the nursery is asked
  { id: "goumi", name: "Goumi", latin: "Elaeagnus multiflora", roles: ["fence-shrub", "berry", "companion"], climates: ["temperate"], zones: [5, 8], heightM: 3, crownM: 3, growth: "medium", spacingM: 2, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#8a9a6a", blossom: "#f0e6c8", blossomSeason: "spring", fruit: "#c0402a", fruitSeason: "summer" }, care: "Plant it with its soil and water it through its first two summers. It feeds the soil around it." }, // unsure: its cousins autumn olive and Russian olive are invasive in North America; goumi is much less so, but a local nursery should confirm

  /* ---- groundcover and small companions ---- */
  { id: "wild-strawberry", name: "Wild strawberry", latin: "Fragaria vesca", roles: ["groundcover"], climates: ["cold", "temperate", "mediterranean"], zones: [4, 9], heightM: 0.2, crownM: 0.4, growth: "fast", spacingM: 0.3, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#5f8a42", blossom: "#f5f2e8", blossomSeason: "spring", fruit: "#c0392b", fruitSeason: "summer" }, care: "Plant it with its soil and keep it watered until it spreads." },
  { id: "comfrey", name: "Comfrey", latin: "Symphytum officinale", roles: ["companion", "groundcover"], climates: ["cold", "temperate", "mediterranean"], zones: [3, 9], heightM: 1, crownM: 1, growth: "fast", spacingM: 0.6, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#4f7a3a", blossom: "#b49ac9", blossomSeason: "summer" }, care: "A piece of root is enough. It will grow." },
  { id: "chives", name: "Chives", latin: "Allium schoenoprasum", roles: ["companion"], climates: ["cold", "temperate", "mediterranean"], zones: [3, 9], heightM: 0.4, crownM: 0.3, growth: "fast", spacingM: 0.3, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#6f9a4a", blossom: "#b79ac4", blossomSeason: "spring" }, care: "Bring a clump with its soil. It can be divided later." },
  { id: "thyme", name: "Creeping thyme", latin: "Thymus serpyllum", roles: ["groundcover", "companion"], climates: ["cold", "temperate", "mediterranean", "arid"], zones: [4, 9], heightM: 0.1, crownM: 0.4, growth: "medium", spacingM: 0.3, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#6a8a50", blossom: "#c9a0b8", blossomSeason: "summer" }, care: "Plant it in a sunny spot where the soil drains well." },
  { id: "oregano", name: "Oregano", latin: "Origanum vulgare", roles: ["groundcover", "companion"], climates: ["temperate", "mediterranean", "arid"], zones: [5, 9], heightM: 0.5, crownM: 0.5, growth: "medium", spacingM: 0.4, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#6a8f4a", blossom: "#d4b0c8", blossomSeason: "summer" }, care: "Plant it in a sunny spot where the soil drains well." },

  /* ---- orchard: the books' apple, pear, cherry and plum, then the warm-country fruit ---- */
  { id: "apple", name: "Apple", latin: "Malus domestica", roles: ["orchard"], climates: ["cold", "temperate", "mediterranean"], zones: [3, 9], heightM: 7, crownM: 6, growth: "medium", spacingM: 7, needsPartner: true, partnerGroup: "apple", companions: ["comfrey", "chives"], bareRoot: true, evergreen: false, colors: { leaf: "#7aa04f", autumn: "#c9893a", blossom: "#f6d9e4", blossomSeason: "spring", fruit: "#c43d2a", fruitSeason: "autumn" }, care: PAIR },
  { id: "pear", name: "Pear", latin: "Pyrus communis", roles: ["orchard"], climates: ["cold", "temperate", "mediterranean"], zones: [4, 9], heightM: 9, crownM: 5, growth: "medium", spacingM: 6, needsPartner: true, partnerGroup: "pear", companions: ["comfrey", "chives", "goumi"], bareRoot: true, evergreen: false, colors: { leaf: "#7aa04f", autumn: "#b8562f", blossom: "#fffaf0", blossomSeason: "spring", fruit: "#c9b458", fruitSeason: "autumn" }, care: PAIR },
  { id: "sour-cherry", name: "Sour cherry", latin: "Prunus cerasus", roles: ["orchard"], climates: ["cold", "temperate"], zones: [4, 7], heightM: 5, crownM: 5, growth: "medium", spacingM: 5, needsPartner: false, companions: ["comfrey", "chives"], bareRoot: true, evergreen: false, colors: { leaf: "#6f9a48", autumn: "#c9893a", blossom: "#fbf1f1", blossomSeason: "spring", fruit: "#a82a30", fruitSeason: "summer" }, care: BARE },
  { id: "sweet-cherry", name: "Sweet cherry", latin: "Prunus avium", roles: ["orchard", "great-tree"], climates: ["temperate", "mediterranean"], zones: [5, 8], heightM: 9, crownM: 7, growth: "medium", spacingM: 8, needsPartner: true, partnerGroup: "sweet-cherry", companions: ["comfrey", "chives"], bareRoot: true, evergreen: false, colors: { leaf: "#6f9a48", autumn: "#c9693a", blossom: "#fbf3f3", blossomSeason: "spring", fruit: "#7a1f2e", fruitSeason: "summer" }, care: PAIR },
  { id: "european-plum", name: "European plum", latin: "Prunus domestica", roles: ["orchard"], climates: ["cold", "temperate"], zones: [5, 8], heightM: 6, crownM: 5, growth: "medium", spacingM: 5, needsPartner: true, partnerGroup: "european-plum", companions: ["comfrey", "chives"], bareRoot: true, evergreen: false, colors: { leaf: "#6f9a48", autumn: "#c9893a", blossom: "#fbf6f0", blossomSeason: "spring", fruit: "#5a3a6a", fruitSeason: "summer" }, care: "Bring a different European plum than its neighbor so both can fruit." }, // unsure: a few European plums fruit alone, but most do better with a partner, so a partner is asked for
  { id: "japanese-plum", name: "Japanese plum", latin: "Prunus salicina", roles: ["orchard"], climates: ["temperate", "mediterranean"], zones: [5, 9], heightM: 5, crownM: 5, growth: "medium", spacingM: 5, needsPartner: true, partnerGroup: "japanese-plum", companions: ["comfrey", "chives"], bareRoot: true, evergreen: false, colors: { leaf: "#6f9a48", autumn: "#c9893a", blossom: "#fbf3f0", blossomSeason: "spring", fruit: "#b8402f", fruitSeason: "summer" }, care: "Bring a different Japanese plum than its neighbor so both can fruit." },
  { id: "peach", name: "Peach", latin: "Prunus persica", roles: ["orchard"], climates: ["temperate", "mediterranean"], zones: [5, 8], heightM: 5, crownM: 5, growth: "fast", spacingM: 5, needsPartner: false, companions: ["comfrey", "chives"], bareRoot: true, evergreen: false, colors: { leaf: "#6f9a48", autumn: "#d9a23a", blossom: "#f0b4b8", blossomSeason: "spring", fruit: "#e08a5a", fruitSeason: "summer" }, care: BARE },

  /* ---- the Mediterranean ---- */
  { id: "olive", name: "Olive", latin: "Olea europaea", roles: ["family-tree", "great-tree", "orchard"], climates: ["mediterranean", "arid"], zones: [8, 10], heightM: 8, crownM: 7, growth: "slow", spacingM: 6, needsPartner: false, companions: ["rosemary", "lavender", "thyme"], bareRoot: false, evergreen: true, colors: { leaf: "#8a9a6a", blossom: "#f3efdc", blossomSeason: "spring", fruit: "#4a5a3a", fruitSeason: "autumn" }, care: POT }, // unsure: many olives fruit alone but a second tree often improves the crop, so no partner is demanded
  { id: "carob", name: "Carob", latin: "Ceratonia siliqua", roles: ["family-tree", "great-tree", "orchard"], climates: ["mediterranean", "arid", "subtropical"], zones: [9, 11], heightM: 10, crownM: 10, growth: "slow", spacingM: 8, needsPartner: false, companions: ["rosemary", "lavender", "thyme"], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a40", fruit: "#5a3a2a", fruitSeason: "autumn" }, care: "Plant it young, since its root goes deep. Ask the nursery for a grafted tree that fruits." }, // unsure: wild carobs are male or female; grafted trees are sold with both parts, so no partner is demanded
  { id: "holm-oak", name: "Holm oak", latin: "Quercus ilex", roles: ["great-tree", "family-tree"], climates: ["mediterranean"], zones: [7, 9], heightM: 20, crownM: 15, growth: "slow", spacingM: 10, needsPartner: false, companions: FAMILY, bareRoot: false, evergreen: true, colors: { leaf: "#3f5a3a" }, care: POT },
  { id: "cedar-of-lebanon", name: "Cedar of Lebanon", latin: "Cedrus libani", roles: ["family-tree", "great-tree"], climates: ["temperate", "mediterranean"], zones: [6, 8], heightM: 30, crownM: 20, growth: "slow", spacingM: 14, needsPartner: false, companions: ["thyme", "oregano"], bareRoot: false, evergreen: true, colors: { leaf: "#3f5a45" }, care: POT }, // unsure: zones 5 to 7 in some lists and 6 to 9 in others; 6 to 8 is the cautious middle
  { id: "italian-cypress", name: "Italian cypress", latin: "Cupressus sempervirens", roles: ["fence-tree"], climates: ["mediterranean", "arid", "subtropical"], zones: [8, 10], heightM: 20, crownM: 3, growth: "medium", spacingM: 2.5, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#2f4a35" }, care: POT },
  { id: "strawberry-tree", name: "Strawberry tree", latin: "Arbutus unedo", roles: ["fence-tree", "fence-shrub", "berry"], climates: ["mediterranean"], zones: [8, 10], heightM: 6, crownM: 5, growth: "medium", spacingM: 4, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#4a6a40", blossom: "#f3eadc", blossomSeason: "autumn", fruit: "#c0402a", fruitSeason: "autumn" }, care: POT }, // unsure: zones 7 to 10 in some lists; 8 to 10 is the cautious middle
  { id: "bay-laurel", name: "Bay laurel", latin: "Laurus nobilis", roles: ["fence-tree", "fence-shrub"], climates: ["mediterranean"], zones: [8, 10], heightM: 8, crownM: 4, growth: "slow", spacingM: 2, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a45" }, care: POT },
  { id: "fig", name: "Fig", latin: "Ficus carica", roles: ["orchard", "fence-shrub"], climates: ["mediterranean", "arid", "subtropical"], zones: [7, 10], heightM: 5, crownM: 6, growth: "fast", spacingM: 5, needsPartner: false, companions: ["rosemary", "oregano", "thyme"], bareRoot: false, evergreen: false, colors: { leaf: "#5f8a42", autumn: "#d9b446", fruit: "#6a4a5a", fruitSeason: "summer" }, care: POT }, // unsure: zone 7 figs die back in hard winters but regrow from the roots
  { id: "pomegranate", name: "Pomegranate", latin: "Punica granatum", roles: ["orchard", "fence-shrub"], climates: ["mediterranean", "arid", "subtropical"], zones: [7, 10], heightM: 4, crownM: 3, growth: "medium", spacingM: 4, needsPartner: false, companions: ["rosemary", "lavender", "thyme"], bareRoot: false, evergreen: false, colors: { leaf: "#6f9a48", autumn: "#d9b446", blossom: "#d9482f", blossomSeason: "summer", fruit: "#b8302a", fruitSeason: "autumn" }, care: POT }, // unsure: crowns of 3 to 4 m are reported; 3 is chosen so it fits a small yard
  { id: "almond", name: "Almond", latin: "Prunus dulcis", roles: ["orchard"], climates: ["mediterranean", "arid"], zones: [7, 9], heightM: 6, crownM: 6, growth: "fast", spacingM: 6, needsPartner: true, partnerGroup: "almond", companions: ["rosemary", "thyme", "oregano"], bareRoot: true, evergreen: false, colors: { leaf: "#7aa04f", autumn: "#d9b446", blossom: "#f8e6e8", blossomSeason: "winter", fruit: "#a8845a", fruitSeason: "autumn" }, care: PAIR }, // unsure: a few almonds fruit alone, but most need a second variety
  { id: "apricot", name: "Apricot", latin: "Prunus armeniaca", roles: ["orchard"], climates: ["mediterranean", "arid", "temperate"], zones: [5, 8], heightM: 5, crownM: 5, growth: "medium", spacingM: 5, needsPartner: false, companions: ["rosemary", "thyme", "oregano"], bareRoot: true, evergreen: false, colors: { leaf: "#6f9a48", autumn: "#d9a23a", blossom: "#f8e8e4", blossomSeason: "spring", fruit: "#e0963a", fruitSeason: "summer" }, care: BARE },
  { id: "grape", name: "Grape", latin: "Vitis vinifera", roles: ["berry"], climates: ["temperate", "mediterranean", "arid"], zones: [6, 9], heightM: 3, crownM: 3, growth: "fast", spacingM: 2.5, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#6f9a48", autumn: "#c9893a", fruit: "#5a3a6a", fruitSeason: "autumn" }, care: "Keep the roots damp until it is in the ground. It will need a wire or a trellis to climb." },
  { id: "lavender", name: "Lavender", latin: "Lavandula angustifolia", roles: ["companion"], climates: ["temperate", "mediterranean", "arid"], zones: [5, 8], heightM: 0.6, crownM: 0.8, growth: "medium", spacingM: 0.6, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#8a9a7a", blossom: "#9b8ab8", blossomSeason: "summer" }, care: "Plant it in a sunny spot where the soil drains well." },
  { id: "rosemary", name: "Rosemary", latin: "Salvia rosmarinus", roles: ["fence-shrub", "companion"], climates: ["mediterranean", "arid"], zones: [8, 10], heightM: 1.5, crownM: 1.5, growth: "medium", spacingM: 1, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#5a7a50", blossom: "#9fb4d0", blossomSeason: "spring" }, care: "Plant it in a sunny spot where the soil drains well, and water it sparingly once it has settled." }, // unsure: some forms are hardy in zone 7 and some only in zone 8; 8 to 10 is the cautious middle
  { id: "black-mulberry", name: "Black mulberry", latin: "Morus nigra", roles: ["orchard", "berry"], climates: ["mediterranean", "arid"], zones: [7, 10], heightM: 10, crownM: 9, growth: "slow", spacingM: 8, needsPartner: false, companions: ["thyme", "oregano"], bareRoot: false, evergreen: false, colors: { leaf: "#5f8a42", autumn: "#d9b446", fruit: "#4a2a3a", fruitSeason: "summer" }, care: POT }, // unsure: zones 5 or 6 to 9 in some lists, 7 to 10 is the cautious middle; white mulberry is left out because it spreads in North America

  /* ---- the subtropics ---- */
  { id: "southern-live-oak", name: "Southern live oak", latin: "Quercus virginiana", roles: ["family-tree", "great-tree"], climates: ["subtropical"], zones: [8, 10], heightM: 18, crownM: 25, growth: "slow", spacingM: 15, needsPartner: false, companions: ["perennial-peanut", "lemongrass"], bareRoot: false, evergreen: true, colors: { leaf: "#3f5a3a" }, care: POT }, // unsure: the crown can reach 30 m or more; 25 m is the cautious middle
  { id: "pecan", name: "Pecan", latin: "Carya illinoinensis", roles: ["great-tree", "family-tree", "orchard"], climates: ["subtropical"], zones: [6, 9], heightM: 25, crownM: 20, growth: "medium", spacingM: 15, needsPartner: true, partnerGroup: "pecan", companions: ["perennial-peanut"], bareRoot: true, evergreen: false, colors: { leaf: "#5f8a42", autumn: "#d9b446", fruit: "#8a6a3a", fruitSeason: "autumn" }, care: "Plant two kinds that flower at different times, so they can pollinate each other. Keep the roots damp until planting." }, // unsure: most lists give zones 5 to 9, but nuts ripen reliably only from zone 6 up, so 6 to 9 is the cautious middle
  { id: "macadamia", name: "Macadamia", latin: "Macadamia integrifolia", roles: ["great-tree", "family-tree", "orchard"], climates: ["subtropical", "tropical"], zones: [9, 11], heightM: 12, crownM: 10, growth: "medium", spacingM: 8, needsPartner: false, companions: ["perennial-peanut", "lemongrass"], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#f0ece0", blossomSeason: "spring", fruit: "#7a5a3a", fruitSeason: "autumn" }, care: POT },
  { id: "avocado", name: "Avocado", latin: "Persea americana", roles: ["orchard", "great-tree"], climates: ["subtropical", "tropical", "mediterranean"], zones: [9, 12], heightM: 10, crownM: 8, growth: "medium", spacingM: 7, needsPartner: true, partnerGroup: "avocado", companions: ["pigeon-pea", "lemongrass"], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#e8e0a8", blossomSeason: "spring", fruit: "#3a4a2a", fruitSeason: "autumn" }, care: "Bring one of each flowering type, called A and B, so both can fruit. Ask the nursery which is which." }, // zones run to 12: it is grown across the lowland tropics, where the default tropical zone is 12
  { id: "orange", name: "Orange", latin: "Citrus sinensis", roles: ["orchard"], climates: ["subtropical", "mediterranean"], zones: [9, 11], heightM: 6, crownM: 5, growth: "medium", spacingM: 5, needsPartner: false, companions: ["lemongrass", "perennial-peanut", "rosemary"], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#fbf6ea", blossomSeason: "spring", fruit: "#e0872a", fruitSeason: "winter" }, care: "Plant it with its soil, high so water drains away. Keep it watered through its first two summers and protect it from frost." },
  { id: "lemon", name: "Lemon", latin: "Citrus limon", roles: ["orchard"], climates: ["subtropical", "mediterranean"], zones: [9, 11], heightM: 4, crownM: 4, growth: "medium", spacingM: 4, needsPartner: false, companions: ["lemongrass", "perennial-peanut", "rosemary"], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#fbf6ea", blossomSeason: "spring", fruit: "#e0c43a", fruitSeason: "winter" }, care: "Plant it with its soil, high so water drains away. Keep it watered through its first two summers and protect it from frost." },
  { id: "loquat", name: "Loquat", latin: "Eriobotrya japonica", roles: ["orchard", "fence-tree"], climates: ["subtropical", "mediterranean"], zones: [8, 10], heightM: 7, crownM: 6, growth: "medium", spacingM: 5, needsPartner: false, companions: ["lemongrass", "perennial-peanut"], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#f3ecd8", blossomSeason: "autumn", fruit: "#e0a63a", fruitSeason: "spring" }, care: POT },
  { id: "wax-myrtle", name: "Wax myrtle", latin: "Morella cerifera", roles: ["fence-tree", "fence-shrub", "companion"], climates: ["subtropical"], zones: [7, 10], heightM: 6, crownM: 4, growth: "fast", spacingM: 2.5, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#4a6a45" }, care: "Plant it with its soil and water it well. It feeds the soil around it." },
  { id: "rabbiteye-blueberry", name: "Rabbiteye blueberry", latin: "Vaccinium virgatum", roles: ["berry", "fence-shrub"], climates: ["subtropical"], zones: [7, 9], heightM: 3, crownM: 2.5, growth: "medium", spacingM: 2, needsPartner: true, partnerGroup: "rabbiteye-blueberry", companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#5a8340", autumn: "#b8402f", blossom: "#f5ece8", blossomSeason: "spring", fruit: "#3f4a7a", fruitSeason: "summer" }, care: "It wants acid soil. Bring a different variety than its neighbor so both can fruit." },
  { id: "pigeon-pea", name: "Pigeon pea", latin: "Cajanus cajan", roles: ["fence-shrub", "companion"], climates: ["subtropical", "tropical"], zones: [10, 12], heightM: 3, crownM: 2, growth: "fast", spacingM: 1, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#6a8f4a", blossom: "#e8c43a", blossomSeason: "summer" }, care: "Sow the seeds where they will grow, once the soil is warm. It feeds the soil around it." }, // unsure: a short lived perennial in frost free zones 10 and up, an annual crop elsewhere
  { id: "perennial-peanut", name: "Perennial peanut", latin: "Arachis glabrata", roles: ["groundcover", "companion"], climates: ["subtropical", "tropical"], zones: [9, 11], heightM: 0.3, crownM: 0.6, growth: "medium", spacingM: 0.5, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#5f8a42", blossom: "#e8c43a", blossomSeason: "summer" }, care: "Plant pieces of root or sprigs in damp soil and water until they spread. It feeds the soil." }, // unsure: zones 8b to 11 in some lists; 9 to 11 is the cautious middle
  { id: "sweet-potato", name: "Sweet potato", latin: "Ipomoea batatas", roles: ["groundcover"], climates: ["subtropical", "tropical"], zones: [9, 12], heightM: 0.3, crownM: 1, growth: "fast", spacingM: 0.5, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#5f8a42", blossom: "#c9a0c0", blossomSeason: "summer" }, care: "Plant rooted cuttings of the vine in warm, loose soil and water them in." }, // zones run to 12: it is grown across the lowland tropics, where the default tropical zone is 12
  { id: "lemongrass", name: "Lemongrass", latin: "Cymbopogon citratus", roles: ["companion"], climates: ["subtropical", "tropical"], zones: [10, 12], heightM: 1.2, crownM: 1, growth: "fast", spacingM: 0.8, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#7a9a50" }, care: "Plant a clump with its roots in warm soil. It can be divided later." }, // unsure: some lists say zone 9 with winter cover; 10 to 12 is the cautious middle
  { id: "banana", name: "Banana", latin: "Musa acuminata", roles: ["companion", "orchard"], climates: ["subtropical", "tropical"], zones: [10, 12], heightM: 4, crownM: 3, growth: "fast", spacingM: 3, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#5a8f40", blossom: "#8a3a4a", blossomSeason: "summer", fruit: "#d9c43a", fruitSeason: "summer" }, care: "Plant a young shoot with some roots in rich soil and water it often." }, // unsure: roots survive in zone 9 but fruit needs frost free months
  { id: "papaya", name: "Papaya", latin: "Carica papaya", roles: ["orchard", "berry"], climates: ["subtropical", "tropical"], zones: [10, 12], heightM: 5, crownM: 3, growth: "fast", spacingM: 2.5, needsPartner: false, companions: ["lemongrass"], bareRoot: false, evergreen: true, colors: { leaf: "#5a8f40", blossom: "#f0ecd0", blossomSeason: "summer", fruit: "#e0963a", fruitSeason: "autumn" }, care: "Plant two or three together, since not every seedling fruits. Protect them from frost." },
  { id: "passion-fruit", name: "Passion fruit", latin: "Passiflora edulis", roles: ["berry", "fence-shrub"], climates: ["subtropical", "tropical"], zones: [9, 12], heightM: 4, crownM: 3, growth: "fast", spacingM: 3, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#4f7a40", blossom: "#c9b0d0", blossomSeason: "summer", fruit: "#6a3a5a", fruitSeason: "autumn" }, care: "Plant it by a fence or trellis so it can climb, and water it often." }, // zones run to 12: it is grown across the lowland tropics, where the default tropical zone is 12

  /* ---- the tropics ---- */
  { id: "mango", name: "Mango", latin: "Mangifera indica", roles: ["family-tree", "great-tree", "orchard"], climates: ["tropical", "subtropical"], zones: [10, 12], heightM: 18, crownM: 15, growth: "medium", spacingM: 10, needsPartner: false, companions: ["pigeon-pea", "lemongrass"], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#e8d8a8", blossomSeason: "winter", fruit: "#e09a3a", fruitSeason: "summer" }, care: POT }, // unsure: wild trees reach 30 m or more; 18 m is for a grafted tree
  { id: "ceiba", name: "Ceiba", latin: "Ceiba pentandra", roles: ["family-tree", "great-tree"], climates: ["tropical"], zones: [10, 12], heightM: 40, crownM: 30, growth: "fast", spacingM: 20, needsPartner: false, companions: ["pigeon-pea", "lemongrass"], bareRoot: false, evergreen: false, colors: { leaf: "#4f7a3a", blossom: "#f0e6e0", blossomSeason: "winter" }, care: "Plant it with its soil, in a wide open place. It grows very large." }, // unsure: heights of 40 to 60 m are reported; 40 m is the cautious middle
  { id: "breadfruit", name: "Breadfruit", latin: "Artocarpus altilis", roles: ["great-tree", "family-tree", "orchard"], climates: ["tropical"], zones: [11, 12], heightM: 15, crownM: 10, growth: "medium", spacingM: 10, needsPartner: false, companions: ["pigeon-pea", "lemongrass"], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a40", fruit: "#8aa04a", fruitSeason: "summer" }, care: "Plant it with its soil in a warm, sheltered place and water it often." }, // unsure: some lists say zone 10b to 12; 11 to 12 is the cautious middle
  { id: "cacao", name: "Cacao", latin: "Theobroma cacao", roles: ["orchard"], climates: ["tropical"], zones: [11, 13], heightM: 6, crownM: 5, growth: "medium", spacingM: 3, needsPartner: false, companions: ["banana"], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#f0e6d8", blossomSeason: "summer", fruit: "#c9783a", fruitSeason: "autumn" }, care: "Give it shade from taller plants such as banana, and keep the soil damp." },
  { id: "coffee", name: "Coffee", latin: "Coffea arabica", roles: ["berry", "fence-shrub"], climates: ["tropical"], zones: [10, 12], heightM: 3, crownM: 2, growth: "medium", spacingM: 2, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#fbf6ea", blossomSeason: "spring", fruit: "#b32d3a", fruitSeason: "autumn" }, care: "Give it light shade and keep the soil damp." },
  { id: "pineapple", name: "Pineapple", latin: "Ananas comosus", roles: ["berry", "groundcover"], climates: ["tropical"], zones: [10, 12], heightM: 1, crownM: 1, growth: "medium", spacingM: 0.6, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#6a8a50", fruit: "#d9a63a", fruitSeason: "summer" }, care: "Plant the leafy top of a fruit, or a shoot from the side, in soil that drains well." },
  { id: "gliricidia", name: "Gliricidia", latin: "Gliricidia sepium", roles: ["fence-tree", "companion"], climates: ["tropical"], zones: [10, 12], heightM: 10, crownM: 6, growth: "fast", spacingM: 1.5, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#5f8a42", blossom: "#e8b8c8", blossomSeason: "winter" }, care: "A cut branch as thick as a thumb, pushed into damp ground, will root. It feeds the soil around it." },
  { id: "moringa", name: "Moringa", latin: "Moringa oleifera", roles: ["fence-tree"], climates: ["tropical", "subtropical"], zones: [10, 12], heightM: 8, crownM: 5, growth: "fast", spacingM: 3, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#7aa04f", blossom: "#f5f0e0", blossomSeason: "spring" }, care: "Plant it with its soil or from a cutting, and keep it out of frost." }, // unsure: it grows to 10 m or more if left alone; 8 m assumes a cut back tree

  /* ---- dry places ---- */
  { id: "mesquite", name: "Mesquite", latin: "Prosopis velutina", roles: ["family-tree", "great-tree", "fence-tree"], climates: ["arid"], zones: [8, 11], heightM: 9, crownM: 9, growth: "medium", spacingM: 8, needsPartner: false, companions: ["thyme", "oregano"], bareRoot: false, evergreen: false, colors: { leaf: "#6a8a50", autumn: "#c9b446" }, care: "Plant it young, since its root goes deep, and water it deeply but seldom. It feeds the soil around it." }, // unsure: velvet mesquite is a native of the American southwest; mesquites spread in other dry countries, so a local nursery should confirm
  { id: "palo-verde", name: "Palo verde", latin: "Parkinsonia florida", roles: ["family-tree", "great-tree", "fence-tree"], climates: ["arid"], zones: [8, 11], heightM: 8, crownM: 8, growth: "fast", spacingM: 6, needsPartner: false, companions: ["thyme", "oregano"], bareRoot: false, evergreen: false, colors: { leaf: "#8a9a50", blossom: "#e8d03a", blossomSeason: "spring" }, care: "Plant it young and water it deeply but seldom." }, // unsure: height and crown for a garden tree; zone 8 to 11 is the cautious middle
  { id: "date-palm", name: "Date palm", latin: "Phoenix dactylifera", roles: ["orchard", "great-tree", "family-tree"], climates: ["arid", "mediterranean"], zones: [9, 11], heightM: 20, crownM: 8, growth: "slow", spacingM: 8, needsPartner: true, partnerGroup: "date-palm", companions: ["thyme", "oregano"], bareRoot: false, evergreen: true, colors: { leaf: "#6a8a50", fruit: "#8a5a2a", fruitSeason: "autumn" }, care: "A date palm is male or female. Ask the nursery for a female and a male, so the female can fruit." },
  { id: "jujube", name: "Jujube", latin: "Ziziphus jujuba", roles: ["orchard", "fence-tree"], climates: ["arid", "mediterranean"], zones: [6, 10], heightM: 8, crownM: 5, growth: "medium", spacingM: 5, needsPartner: false, companions: ["thyme", "oregano"], bareRoot: false, evergreen: false, colors: { leaf: "#6f9a48", autumn: "#d9c43a", fruit: "#8a4a2a", fruitSeason: "autumn" }, care: "Plant it with its soil and water it deeply but seldom. It has thorns, so wear gloves." },
  { id: "pistachio", name: "Pistachio", latin: "Pistacia vera", roles: ["orchard"], climates: ["arid", "mediterranean"], zones: [7, 10], heightM: 8, crownM: 8, growth: "slow", spacingM: 7, needsPartner: true, partnerGroup: "pistachio", companions: ["thyme", "oregano"], bareRoot: false, evergreen: false, colors: { leaf: "#6a8a50", autumn: "#d9b446", fruit: "#b8a05a", fruitSeason: "autumn" }, care: "A pistachio is male or female. Ask the nursery for a female and a male, so the female can fruit." },
];

/* ---------------------------------------------------------------------- */
/* the food forest fields: layer, jobs, harvest, keeps                      */
/* ---------------------------------------------------------------------- */

const ALL_YEAR = "spring summer autumn winter";

/** The four food forest fields, written compactly: jobs and seasons are space separated words. */
const f = (layer: Layer, jobs: string, harvest: string, keeps: boolean): Pick<Plant, "layer" | "jobs" | "harvest" | "keeps"> => ({
  layer,
  jobs: (jobs ? jobs.split(" ") : []) as PlantJob[],
  harvest: (harvest ? harvest.split(" ") : []) as Season[],
  keeps,
});

/** The layer, jobs, harvest seasons and keeping of every plant first written without them. */
const FOREST: Record<string, Pick<Plant, "layer" | "jobs" | "harvest" | "keeps">> = {
  "siberian-cedar": f(1, "food windbreak wildlife", "autumn", true),
  oak: f(1, "wildlife mulch windbreak", "", false),
  elm: f(1, "wildlife windbreak", "", false),
  maple: f(1, "food wildlife", "winter spring", true), // unsure: the sap runs from late winter into spring, and the syrup keeps in sealed jars
  linden: f(1, "pollinators scent wildlife mulch", "", false),
  birch: f(1, "wildlife mulch windbreak", "", false),
  walnut: f(1, "food wildlife", "autumn", true),
  rowan: f(2, "wildlife pollinators", "", false),
  hawthorn: f(2, "wildlife pollinators windbreak", "", false),
  "bird-cherry": f(2, "pollinators scent wildlife", "", false),
  alder: f(1, "nitrogen mulch windbreak wildlife", "", false),
  "italian-alder": f(1, "nitrogen mulch windbreak wildlife", "", false),
  raspberry: f(3, "food wildlife pollinators", "summer", false),
  gooseberry: f(3, "food wildlife", "summer", false),
  currant: f(3, "food pollinators", "summer", false),
  lilac: f(3, "scent pollinators windbreak", "", false),
  serviceberry: f(3, "food wildlife pollinators", "summer", false),
  blueberry: f(3, "food wildlife", "summer", false),
  hazel: f(3, "food wildlife pollinators", "autumn", true),
  "sea-buckthorn": f(3, "food nitrogen wildlife windbreak", "autumn", false),
  goumi: f(3, "food nitrogen pollinators", "summer", false),
  "wild-strawberry": f(5, "food ground pollinators", "summer", false),
  comfrey: f(4, "mulch deep-roots pollinators", "", false),
  chives: f(4, "food pest pollinators", "spring summer autumn", false),
  thyme: f(5, "ground pollinators scent food", "spring summer autumn", true),
  oregano: f(5, "food pollinators ground", "spring summer autumn", true),
  apple: f(2, "food pollinators wildlife", "autumn", true),
  pear: f(2, "food pollinators wildlife", "autumn", false),
  "sour-cherry": f(2, "food pollinators", "summer", false),
  "sweet-cherry": f(2, "food pollinators", "summer", false),
  "european-plum": f(2, "food pollinators", "summer", false),
  "japanese-plum": f(2, "food pollinators", "summer", false),
  peach: f(2, "food pollinators", "summer", false),
  olive: f(2, "food windbreak wildlife", "autumn", true),
  carob: f(1, "food wildlife", "autumn", true),
  "holm-oak": f(1, "wildlife windbreak mulch", "", false),
  "cedar-of-lebanon": f(1, "windbreak wildlife", "", false),
  "italian-cypress": f(1, "windbreak", "", false),
  "strawberry-tree": f(2, "food wildlife pollinators", "autumn", false),
  "bay-laurel": f(2, "food scent windbreak", ALL_YEAR, true),
  fig: f(2, "food wildlife", "summer autumn", true), // unsure: figs are dried for keeping, which asks for a long dry spell at harvest
  pomegranate: f(3, "food pollinators wildlife", "autumn", true), // unsure: a large shrub or a small tree; filed as a shrub because most gardens keep it trained low
  almond: f(2, "food pollinators", "autumn", true),
  apricot: f(2, "food pollinators", "summer", false),
  grape: f(7, "food wildlife", "autumn", false),
  lavender: f(4, "scent pollinators pest", "", false),
  rosemary: f(3, "food scent pollinators pest", ALL_YEAR, true),
  "black-mulberry": f(2, "food wildlife", "summer", false),
  "southern-live-oak": f(1, "wildlife windbreak mulch", "", false),
  pecan: f(1, "food wildlife", "autumn", true),
  macadamia: f(1, "food windbreak", "autumn", true),
  avocado: f(2, "food pollinators", "autumn", false),
  orange: f(2, "food scent pollinators", "winter spring", false),
  lemon: f(2, "food scent pollinators", "winter spring", false),
  loquat: f(2, "food pollinators wildlife", "spring", false),
  "wax-myrtle": f(2, "nitrogen windbreak wildlife scent", "", false),
  "rabbiteye-blueberry": f(3, "food wildlife", "summer", false),
  "pigeon-pea": f(3, "food nitrogen mulch", "autumn", true),
  "perennial-peanut": f(5, "nitrogen ground pollinators", "", false),
  "sweet-potato": f(6, "food ground", "autumn", true),
  lemongrass: f(4, "food pest scent", "spring summer autumn", true),
  banana: f(2, "food", "summer", false),
  papaya: f(2, "food", "summer autumn", false),
  "passion-fruit": f(7, "food pollinators", "autumn", false),
  mango: f(1, "food wildlife pollinators", "summer", false),
  ceiba: f(1, "wildlife pollinators", "", false),
  breadfruit: f(1, "food", "summer autumn", false),
  cacao: f(2, "food", "autumn", true),
  coffee: f(3, "food", "autumn", true),
  pineapple: f(4, "food", "summer", false),
  gliricidia: f(2, "nitrogen mulch windbreak", "", false),
  moringa: f(2, "food windbreak", "spring summer autumn", false),
  mesquite: f(2, "food nitrogen deep-roots wildlife", "summer", true), // unsure: the pods are milled to flour in dry country; a mesquite fixes nitrogen only where its roots reach moisture
  "palo-verde": f(2, "pollinators wildlife", "", false),
  "date-palm": f(1, "food wildlife", "autumn", true),
  jujube: f(2, "food pollinators", "autumn", true),
  pistachio: f(2, "food", "autumn", true),
};

/** A plant that fills a layer and no older role: the library's forest additions. */
type MorePlant = Omit<Plant, "roles" | "needsPartner" | "companions" | "bareRoot" | "evergreen" | "partnerGroup" | "life" | "annualBelowZone" | "family" | "light" | "spreads"> &
  Partial<Pick<Plant, "roles" | "needsPartner" | "partnerGroup" | "companions" | "bareRoot" | "evergreen" | "life" | "annualBelowZone">>;
const lp = (p: MorePlant): Plant => ({ roles: ["layer-plant"], needsPartner: false, companions: [], bareRoot: false, evergreen: false, life: "perennial", family: "", light: "sun", ...p });

const SUN = "Plant it in a sunny spot where the soil drains well.";
const WELCOME = "Ask a local nursery whether it is welcome near you.";
const ASK = "ask a local nursery whether it is welcome near you.";
const SOW = "Sow the seeds where they will grow, once the soil is warm.";
const LOG = "Keep the logs or the bed damp and in shade.";

const MORE: Plant[] = [
  /* ---- layer 1: tall trees ---- */
  lp({ id: "sweet-chestnut", name: "Sweet chestnut", latin: "Castanea sativa", climates: ["temperate", "mediterranean"], zones: [5, 8], heightM: 25, crownM: 18, growth: "slow", spacingM: 12, bareRoot: true, colors: { leaf: "#5f8a42", autumn: "#c9a43a", blossom: "#e6dfa0", blossomSeason: "summer", fruit: "#8a5a2a", fruitSeason: "autumn" }, care: "Keep the roots damp until it is in the ground. Ask a local nursery which chestnut suits your region.", ...f(1, "food wildlife pollinators", "autumn", true) }), // unsure: zones 4 to 8 in some lists; chestnut blight in North America means a local nursery picks the kind
  lp({ id: "tamarind", name: "Tamarind", latin: "Tamarindus indica", climates: ["arid", "subtropical", "tropical"], zones: [10, 12], heightM: 20, crownM: 12, growth: "slow", spacingM: 12, evergreen: true, colors: { leaf: "#4f7a3a", blossom: "#ecd7a0", blossomSeason: "summer", fruit: "#8a5a3a", fruitSeason: "winter" }, care: "Plant it with its soil in full sun, and water it deeply but seldom once it has settled.", ...f(1, "food windbreak wildlife", "winter spring", true) }), // unsure: heights of 12 to 25 m are reported; 20 m is the cautious middle
  lp({ id: "stone-pine", name: "Stone pine", latin: "Pinus pinea", climates: ["mediterranean"], zones: [8, 10], heightM: 20, crownM: 12, growth: "slow", spacingM: 10, evergreen: true, colors: { leaf: "#3f5a3a" }, care: "Plant it young, since its root goes deep. Water it through its first two summers.", ...f(1, "food windbreak wildlife", "autumn winter", true) }), // unsure: some lists say zone 7 in a sheltered place; 8 to 10 is the cautious middle

  /* ---- layer 3: shrubs ---- */
  lp({ id: "elderberry", name: "Elderberry", latin: "Sambucus nigra", climates: ["cold", "temperate", "mediterranean"], zones: [4, 9], heightM: 4, crownM: 3, growth: "fast", spacingM: 2.5, bareRoot: true, colors: { leaf: "#5f8a42", blossom: "#f3efe0", blossomSeason: "summer", fruit: "#3a2a4a", fruitSeason: "summer" }, care: "Keep the roots damp until it is in the ground. Cook the berries before eating them.", ...f(3, "food pollinators wildlife", "summer autumn", false) }), // unsure: zones 3 to 9 in some lists, 4 to 9 is the cautious middle
  lp({ id: "goji", name: "Goji", latin: "Lycium barbarum", climates: ["cold", "temperate", "mediterranean", "arid"], zones: [4, 9], heightM: 2.5, crownM: 2.5, growth: "fast", spacingM: 2, colors: { leaf: "#7a9a5a", blossom: "#b49ac9", blossomSeason: "summer", fruit: "#d9482f", fruitSeason: "autumn" }, care: "Plant it with its soil in full sun. It spreads by suckers, so ask a local nursery whether it is welcome near you.", ...f(3, "food pollinators wildlife", "summer autumn", true) }), // unsure: zones 3 to 10 in some lists, 4 to 9 is the cautious middle
  lp({ id: "siberian-pea-shrub", name: "Siberian pea shrub", latin: "Caragana arborescens", climates: ["cold", "temperate"], zones: [2, 7], heightM: 4, crownM: 3, growth: "fast", spacingM: 1.5, bareRoot: true, colors: { leaf: "#7a9a5a", blossom: "#e8d03a", blossomSeason: "spring" }, care: `Keep the roots damp until it is in the ground. It feeds the soil and slows the wind. ${WELCOME}`, ...f(3, "nitrogen windbreak pollinators wildlife", "", false) }), // unsure: it sows itself in parts of the northern plains, so the care line sends the guest to a local nursery
  lp({ id: "myrtle", name: "Myrtle", latin: "Myrtus communis", climates: ["mediterranean", "subtropical"], zones: [8, 10], heightM: 3, crownM: 2.5, growth: "slow", spacingM: 2, evergreen: true, colors: { leaf: "#3f6a45", blossom: "#fbf6ea", blossomSeason: "summer", fruit: "#2a2a4a", fruitSeason: "autumn" }, care: POT, ...f(3, "scent food pollinators wildlife", "autumn", false) }), // unsure: 3 m is a garden shrub; in the wild it grows taller
  lp({ id: "feijoa", name: "Feijoa", latin: "Acca sellowiana", climates: ["mediterranean", "subtropical"], zones: [8, 11], heightM: 4, crownM: 3.5, growth: "medium", spacingM: 3, evergreen: true, colors: { leaf: "#5a7a50", blossom: "#f2d9dc", blossomSeason: "spring", fruit: "#7a9a4a", fruitSeason: "autumn" }, care: "Plant it with its soil, in sun or light shade. Two plants give a better crop than one.", ...f(3, "food pollinators wildlife", "autumn", false) }), // unsure: zones 8 to 11, and a few forms fruit alone, so no partner is demanded
  lp({ id: "caper", name: "Caper bush", latin: "Capparis spinosa", climates: ["mediterranean", "arid"], zones: [8, 11], heightM: 1, crownM: 1.5, growth: "slow", spacingM: 1.5, colors: { leaf: "#6a8a50", blossom: "#f5efe8", blossomSeason: "summer", fruit: "#5a7a3a", fruitSeason: "summer" }, care: "Plant it where the soil drains very well, such as a wall or a bank, in full sun. Water it sparingly.", ...f(3, "food pollinators wildlife", "spring summer", true) }), // unsure: the height varies from half a meter to 1.5 m with pruning
  lp({ id: "prickly-pear", name: "Prickly pear", latin: "Opuntia ficus-indica", climates: ["arid", "mediterranean", "subtropical"], zones: [8, 11], heightM: 3, crownM: 2.5, growth: "medium", spacingM: 2.5, evergreen: true, colors: { leaf: "#6f8a50", blossom: "#e8c43a", blossomSeason: "summer", fruit: "#b8302a", fruitSeason: "autumn" }, care: "Set a pad, its cut end dried a few days, in sunny, sandy soil. It has fine spines, so wear thick gloves. It spreads, so ask a local nursery whether it is welcome near you.", ...f(3, "food wildlife", "summer autumn", false) }), // unsure: heights of 3 to 5 m are reported; it is restricted in some countries and states
  lp({ id: "tea", name: "Tea plant", latin: "Camellia sinensis", climates: ["temperate", "subtropical", "tropical"], zones: [7, 11], heightM: 2.5, crownM: 2, growth: "slow", spacingM: 1.2, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#f5f0e0", blossomSeason: "autumn" }, care: "It wants acid soil and light shade. Plant it with its soil and pick only the soft new tips.", ...f(3, "food", "spring summer autumn", true) }), // unsure: hardy to zone 7 in a sheltered place; 7 to 11 covers the cold hardy and the warm country forms
  lp({ id: "acerola", name: "Acerola", latin: "Malpighia emarginata", climates: ["subtropical", "tropical"], zones: [9, 12], heightM: 3, crownM: 3, growth: "fast", spacingM: 2.5, evergreen: true, colors: { leaf: "#4f7a40", blossom: "#e8a0b8", blossomSeason: "summer", fruit: "#c0302a", fruitSeason: "summer" }, care: "Plant it with its soil in sun, and water it often. Keep it out of frost.", ...f(3, "food pollinators wildlife", "summer autumn", false) }), // unsure: zone 9 only with frost cover; 9 to 12 is the cautious middle
  lp({ id: "roselle", name: "Roselle", latin: "Hibiscus sabdariffa", climates: ["subtropical", "tropical"], zones: [9, 12], heightM: 2, crownM: 1.2, growth: "fast", spacingM: 1, colors: { leaf: "#6a8a50", blossom: "#f2e0a8", blossomSeason: "autumn", fruit: "#a82a3a", fruitSeason: "autumn" }, care: `${SOW} Save some seed, since it is short lived.`, ...f(3, "food pollinators", "autumn", true) }), // unsure: a short lived perennial in frost free zones and an annual elsewhere
  lp({ id: "chaya", name: "Chaya", latin: "Cnidoscolus aconitifolius", climates: ["subtropical", "tropical"], zones: [9, 12], heightM: 3, crownM: 2.5, growth: "fast", spacingM: 2, colors: { leaf: "#4f8a40", blossom: "#f5f0e0", blossomSeason: "summer" }, care: "Plant a cutting as thick as a thumb in damp soil. Always cook the leaves well before eating.", ...f(3, "food pollinators", "spring summer autumn", false) }), // unsure: zone 9 with frost cover; 9 to 12 is the cautious middle

  /* ---- layer 4: herbs ---- */
  lp({ id: "rhubarb", name: "Rhubarb", latin: "Rheum rhabarbarum", climates: ["cold", "temperate"], zones: [3, 8], heightM: 1, crownM: 1.2, growth: "medium", spacingM: 1, colors: { leaf: "#5a8a40", blossom: "#f2ead8", blossomSeason: "summer" }, care: "Plant a piece of crown with a bud in rich soil. Eat only the stalks, never the leaves.", ...f(4, "food", "spring summer", false) }),
  lp({ id: "sorrel", name: "Sorrel", latin: "Rumex acetosa", climates: ["cold", "temperate", "mediterranean"], zones: [3, 9], heightM: 0.6, crownM: 0.4, growth: "fast", spacingM: 0.3, colors: { leaf: "#6f9a48" }, care: "Sow the seeds or plant a clump with its soil. It sows itself a little, so cut the flower stalks if you want less.", ...f(4, "food pollinators", "spring summer autumn", false) }),
  lp({ id: "lovage", name: "Lovage", latin: "Levisticum officinale", climates: ["cold", "temperate"], zones: [3, 8], heightM: 1.8, crownM: 1, growth: "medium", spacingM: 0.8, colors: { leaf: "#4f7a3a", blossom: "#d9d070", blossomSeason: "summer" }, care: "Plant a clump with its soil. It grows tall, so give it a back corner.", ...f(4, "food pollinators", "spring summer autumn", true) }),
  lp({ id: "yarrow", name: "Yarrow", latin: "Achillea millefolium", climates: ["cold", "temperate", "mediterranean", "arid"], zones: [3, 9], heightM: 0.8, crownM: 0.6, growth: "fast", spacingM: 0.4, colors: { leaf: "#7a9a6a", blossom: "#f2ead8", blossomSeason: "summer" }, care: `Plant it with its soil in sun. It spreads by its roots, so ${ASK}`, ...f(4, "pollinators wildlife mulch medicine", "", false) }),
  lp({ id: "sage", name: "Sage", latin: "Salvia officinalis", climates: ["temperate", "mediterranean", "arid"], zones: [5, 8], heightM: 0.7, crownM: 0.8, growth: "medium", spacingM: 0.6, evergreen: true, colors: { leaf: "#8a9a7a", blossom: "#9b8ab8", blossomSeason: "summer" }, care: SUN, ...f(4, "food pollinators pest scent", ALL_YEAR, true) }), // unsure: zones 4 to 8 in some lists; 5 to 8 is the cautious middle
  lp({ id: "mint", name: "Mint", latin: "Mentha spicata", climates: ["cold", "temperate", "mediterranean", "subtropical"], zones: [3, 9], heightM: 0.6, crownM: 0.8, growth: "fast", spacingM: 0.5, colors: { leaf: "#4f8a40", blossom: "#c9a0c8", blossomSeason: "summer" }, care: `Plant it in a pot sunk in the ground, or where it may roam, since it spreads fast. ${WELCOME}`, ...f(4, "food pollinators pest scent ground", "spring summer autumn", true) }),
  lp({ id: "lemon-balm", name: "Lemon balm", latin: "Melissa officinalis", climates: ["cold", "temperate", "mediterranean"], zones: [4, 9], heightM: 0.8, crownM: 0.7, growth: "fast", spacingM: 0.5, colors: { leaf: "#6f9a48", blossom: "#f2ead8", blossomSeason: "summer" }, care: "Plant it with its soil. It sows itself freely, so cut the flowers if you want less.", ...f(4, "food pollinators scent pest", "spring summer autumn", true) }),
  lp({ id: "aloe-vera", name: "Aloe vera", latin: "Aloe vera", climates: ["arid", "subtropical", "tropical"], zones: [9, 11], heightM: 0.6, crownM: 0.6, growth: "slow", spacingM: 0.6, evergreen: true, colors: { leaf: "#6a9a70", blossom: "#e08a3a", blossomSeason: "spring" }, care: "Plant it in sandy, well drained soil in sun. Water it sparingly and keep it out of frost.", ...f(4, "medicine pollinators", "", false) }), // unsure: zone 9 only with frost cover
  lp({ id: "agave", name: "Agave", latin: "Agave americana", climates: ["arid", "mediterranean", "subtropical"], zones: [8, 11], heightM: 2, crownM: 3, growth: "slow", spacingM: 3, evergreen: true, colors: { leaf: "#7a9a8a", blossom: "#e8d03a", blossomSeason: "summer" }, care: `Plant a pup in sandy, well drained soil in full sun. It has sharp spines, so wear gloves. ${WELCOME}`, ...f(4, "pollinators wildlife", "", false) }), // unsure: the leaf rosette is 2 m tall; one flower stalk reaches 6 m after many years, and it spreads by pups
  lp({ id: "holy-basil", name: "Holy basil", latin: "Ocimum tenuiflorum", climates: ["subtropical", "tropical", "mediterranean"], zones: [9, 12], heightM: 0.8, crownM: 0.6, growth: "fast", spacingM: 0.5, colors: { leaf: "#5a8a48", blossom: "#c9a0c8", blossomSeason: "summer" }, care: `${SOW} Save some seed, since it is short lived.`, ...f(4, "food pollinators scent pest medicine", "spring summer autumn", true) }), // unsure: a short lived perennial in frost free zones and an annual elsewhere
  lp({ id: "culantro", name: "Culantro", latin: "Eryngium foetidum", climates: ["subtropical", "tropical"], zones: [10, 12], heightM: 0.3, crownM: 0.3, growth: "medium", spacingM: 0.3, colors: { leaf: "#4f8a40" }, care: "Sow the seeds where they will grow, in damp soil and shade.", ...f(4, "food pollinators", ALL_YEAR, false) }),
  lp({ id: "dandelion", name: "Dandelion", latin: "Taraxacum officinale", climates: ["cold", "temperate", "mediterranean"], zones: [3, 9], heightM: 0.3, crownM: 0.4, growth: "fast", spacingM: 0.3, colors: { leaf: "#5f8a42", blossom: "#f0d030", blossomSeason: "spring" }, care: "Sow the seeds where it may grow. It sows itself freely, so pick the flowers before they seed if you want less.", ...f(4, "food deep-roots pollinators wildlife mulch", "spring autumn", false) }),

  /* ---- layer 5: ground cover ---- */
  lp({ id: "white-clover", name: "White clover", latin: "Trifolium repens", climates: ["cold", "temperate", "mediterranean", "subtropical"], zones: [3, 10], heightM: 0.15, crownM: 0.6, growth: "fast", spacingM: 0.3, evergreen: true, colors: { leaf: "#5f8a42", blossom: "#f5f2ea", blossomSeason: "summer" }, care: "Sow the seed on bare, raked soil and keep it damp until it covers the ground.", ...f(5, "nitrogen ground pollinators wildlife", "", false) }),
  lp({ id: "lingonberry", name: "Lingonberry", latin: "Vaccinium vitis-idaea", climates: ["cold"], zones: [2, 6], heightM: 0.25, crownM: 0.5, growth: "slow", spacingM: 0.4, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#f5e8e8", blossomSeason: "spring", fruit: "#b02a30", fruitSeason: "autumn" }, care: "It wants acid soil. Plant it with its soil and keep it damp.", ...f(5, "food ground wildlife", "summer autumn", false) }), // unsure: zones 2 to 7 in some lists, 2 to 6 is the cautious middle
  lp({ id: "roman-chamomile", name: "Roman chamomile", latin: "Chamaemelum nobile", climates: ["cold", "temperate", "mediterranean"], zones: [4, 9], heightM: 0.2, crownM: 0.5, growth: "medium", spacingM: 0.3, evergreen: true, colors: { leaf: "#7aa04f", blossom: "#f5f2ea", blossomSeason: "summer" }, care: "Plant it with its soil in sun. It makes a soft mat that can be walked on lightly.", ...f(5, "ground pollinators scent food", "summer", true) }),
  lp({ id: "sweet-violet", name: "Sweet violet", latin: "Viola odorata", climates: ["cold", "temperate", "mediterranean"], zones: [4, 9], heightM: 0.15, crownM: 0.3, growth: "medium", spacingM: 0.3, evergreen: true, colors: { leaf: "#4f7a3a", blossom: "#7a5a9a", blossomSeason: "spring" }, care: `Plant it with its soil in light shade. It spreads by runners and seed, so ${ASK}`, ...f(5, "ground scent pollinators food", "spring", false) }),
  lp({ id: "creeping-rosemary", name: "Creeping rosemary", latin: "Salvia rosmarinus", roles: ["groundcover", "layer-plant"], climates: ["mediterranean", "arid", "subtropical"], zones: [8, 10], heightM: 0.4, crownM: 1, growth: "medium", spacingM: 0.8, evergreen: true, colors: { leaf: "#5a7a50", blossom: "#9fb4d0", blossomSeason: "spring" }, care: SUN, ...f(5, "ground scent pollinators food", ALL_YEAR, true) }),
  lp({ id: "winter-savory", name: "Winter savory", latin: "Satureja montana", climates: ["temperate", "mediterranean", "arid"], zones: [5, 9], heightM: 0.4, crownM: 0.4, growth: "medium", spacingM: 0.3, evergreen: true, colors: { leaf: "#6a8a50", blossom: "#f0e6f0", blossomSeason: "summer" }, care: SUN, ...f(5, "food pollinators pest ground", "spring summer autumn", true) }),
  lp({ id: "purslane", name: "Purslane", latin: "Portulaca oleracea", climates: ["temperate", "mediterranean", "subtropical", "tropical", "arid"], zones: [3, 11], heightM: 0.15, crownM: 0.4, growth: "fast", spacingM: 0.3, colors: { leaf: "#6a9a50", blossom: "#e8d03a", blossomSeason: "summer" }, care: "Scatter the seeds on bare soil in warm weather. It sows itself freely, so pick it before it seeds if you want less.", ...f(5, "food ground", "summer autumn", false) }),
  lp({ id: "winter-squash", name: "Winter squash", latin: "Cucurbita maxima", climates: ["cold", "temperate", "mediterranean"], zones: [3, 10], heightM: 0.5, crownM: 3, growth: "fast", spacingM: 1.5, colors: { leaf: "#4f7a3a", blossom: "#e8b03a", blossomSeason: "summer", fruit: "#d9822a", fruitSeason: "autumn" }, care: "Sow the seeds on a mound of compost once the soil is warm, and give it room to sprawl.", ...f(5, "food ground pollinators", "autumn", true) }), // unsure: an annual, so the zones are the range where the summer is long enough
  lp({ id: "tropical-pumpkin", name: "Tropical pumpkin", latin: "Cucurbita moschata", climates: ["subtropical", "tropical", "arid", "mediterranean"], zones: [8, 12], heightM: 0.5, crownM: 3, growth: "fast", spacingM: 1.5, colors: { leaf: "#4f7a3a", blossom: "#e8b03a", blossomSeason: "summer", fruit: "#d99a3a", fruitSeason: "autumn" }, care: "Sow the seeds on a mound of compost once the soil is warm, and give it room to sprawl.", ...f(5, "food ground pollinators", "autumn", true) }), // unsure: an annual, so the zones are the range where the season is long enough
  lp({ id: "cowpea", name: "Cowpea", latin: "Vigna unguiculata", climates: ["subtropical", "tropical", "arid", "mediterranean"], zones: [8, 12], heightM: 0.6, crownM: 0.8, growth: "fast", spacingM: 0.3, colors: { leaf: "#5f8a42", blossom: "#f0e6f0", blossomSeason: "summer", fruit: "#8a7a4a", fruitSeason: "autumn" }, care: SOW, ...f(5, "food nitrogen ground pollinators", "summer autumn", true) }),
  lp({ id: "gotu-kola", name: "Gotu kola", latin: "Centella asiatica", climates: ["subtropical", "tropical"], zones: [9, 12], heightM: 0.15, crownM: 0.5, growth: "fast", spacingM: 0.3, evergreen: true, colors: { leaf: "#5f9a48" }, care: `Plant it in damp, shady ground. It spreads, so ${ASK}`, ...f(5, "food ground", ALL_YEAR, false) }), // unsure: zone 9 with frost cover; restricted or weedy in a few places

  /* ---- layer 6: roots ---- */
  lp({ id: "garlic", name: "Garlic", latin: "Allium sativum", climates: ["cold", "temperate", "mediterranean", "arid"], zones: [3, 9], heightM: 0.6, crownM: 0.15, growth: "medium", spacingM: 0.15, colors: { leaf: "#6f9a48" }, care: "Push single cloves in, pointed end up, in autumn or late winter.", ...f(6, "food pest", "summer", true) }),
  lp({ id: "onion", name: "Onion", latin: "Allium cepa", climates: ["cold", "temperate", "mediterranean", "subtropical", "arid"], zones: [3, 10], heightM: 0.5, crownM: 0.15, growth: "medium", spacingM: 0.12, colors: { leaf: "#6f9a48" }, care: "Plant small bulbs, called sets, as soon as the soil can be worked.", ...f(6, "food pest", "summer", true) }),
  lp({ id: "carrot", name: "Carrot", latin: "Daucus carota", climates: ["cold", "temperate", "mediterranean", "subtropical", "arid"], zones: [3, 10], heightM: 0.4, crownM: 0.1, growth: "medium", spacingM: 0.08, colors: { leaf: "#6f9a48" }, care: "Sow the seeds where they will grow, in loose soil, and keep them damp until they sprout.", ...f(6, "food", "summer autumn", true) }),
  lp({ id: "beet", name: "Beet", latin: "Beta vulgaris", climates: ["cold", "temperate", "mediterranean", "subtropical", "arid"], zones: [3, 10], heightM: 0.4, crownM: 0.25, growth: "medium", spacingM: 0.1, colors: { leaf: "#7a4a4a" }, care: "Sow the seeds where they will grow, and thin the seedlings to a hand's width.", ...f(6, "food", "summer autumn", true) }),
  lp({ id: "potato", name: "Potato", latin: "Solanum tuberosum", climates: ["cold", "temperate", "mediterranean"], zones: [3, 10], heightM: 0.7, crownM: 0.6, growth: "medium", spacingM: 0.35, colors: { leaf: "#5f8a42", blossom: "#f0e6f0", blossomSeason: "summer" }, care: "Plant seed potatoes, which are sold for planting, in loose soil, and pile soil up around the stems.", ...f(6, "food", "summer autumn", true) }),
  lp({ id: "parsnip", name: "Parsnip", latin: "Pastinaca sativa", climates: ["cold", "temperate"], zones: [2, 9], heightM: 0.6, crownM: 0.3, growth: "medium", spacingM: 0.1, colors: { leaf: "#5f8a42" }, care: "Sow fresh seed where it will grow. The roots can stay in the ground and be dug through winter.", ...f(6, "food deep-roots", "autumn winter", true) }),
  lp({ id: "jerusalem-artichoke", name: "Jerusalem artichoke", latin: "Helianthus tuberosus", climates: ["cold", "temperate", "mediterranean"], zones: [3, 9], heightM: 2.5, crownM: 1, growth: "fast", spacingM: 0.6, colors: { leaf: "#6f9a48", blossom: "#e8c43a", blossomSeason: "autumn" }, care: `Plant a few tubers in spring. It spreads by its tubers, so ${ASK}`, ...f(6, "food windbreak pollinators wildlife", "autumn winter", false) }),
  lp({ id: "daikon", name: "Daikon radish", latin: "Raphanus sativus", climates: ["cold", "temperate", "mediterranean", "subtropical", "arid"], zones: [2, 10], heightM: 0.6, crownM: 0.3, growth: "fast", spacingM: 0.15, colors: { leaf: "#6f9a48", blossom: "#f5f2ea", blossomSeason: "spring" }, care: "Sow the seeds where they will grow, and leave a few to flower for the bees.", ...f(6, "food deep-roots pollinators", "autumn winter", true) }),
  lp({ id: "ginger", name: "Ginger", latin: "Zingiber officinale", climates: ["subtropical", "tropical"], zones: [9, 12], heightM: 0.9, crownM: 0.4, growth: "medium", spacingM: 0.3, colors: { leaf: "#6a9a50" }, care: "Plant a piece of root with a bud in rich, damp soil and light shade. Keep it out of frost.", ...f(6, "food", "autumn winter", true) }),
  lp({ id: "turmeric", name: "Turmeric", latin: "Curcuma longa", climates: ["subtropical", "tropical"], zones: [9, 12], heightM: 1, crownM: 0.6, growth: "medium", spacingM: 0.4, colors: { leaf: "#5f8a42", blossom: "#f0e6d8", blossomSeason: "summer" }, care: "Plant a piece of root with a bud in rich, damp soil and light shade. Keep it out of frost.", ...f(6, "food", "autumn winter", true) }),
  lp({ id: "cassava", name: "Cassava", latin: "Manihot esculenta", climates: ["tropical", "subtropical"], zones: [10, 12], heightM: 2.5, crownM: 1.2, growth: "fast", spacingM: 1, colors: { leaf: "#4f7a3a" }, care: "Plant a stem piece as long as a forearm in loose soil. Cook the roots well and never eat them raw.", ...f(6, "food", "autumn winter", false) }), // unsure: the roots can be dug in any month after about eight months, and they do not keep once dug
  lp({ id: "arrowroot", name: "Arrowroot", latin: "Maranta arundinacea", climates: ["tropical", "subtropical"], zones: [9, 12], heightM: 1, crownM: 0.8, growth: "medium", spacingM: 0.5, colors: { leaf: "#4f8a40", blossom: "#f5f2ea", blossomSeason: "summer" }, care: "Plant a piece of root with a bud in rich, damp soil and light shade.", ...f(6, "food", "autumn winter", true) }),

  /* ---- layer 7: vines ---- */
  lp({ id: "hardy-kiwi", name: "Hardy kiwi", latin: "Actinidia arguta", climates: ["cold", "temperate"], zones: [4, 8], heightM: 6, crownM: 4, growth: "fast", spacingM: 3, needsPartner: true, partnerGroup: "hardy-kiwi", bareRoot: true, colors: { leaf: "#5f8a42", blossom: "#f5f2ea", blossomSeason: "spring", fruit: "#7a9a4a", fruitSeason: "autumn" }, care: "Plant one male for every few females, and give them a strong trellis. Keep the roots damp until planting.", ...f(7, "food pollinators wildlife", "autumn", false) }), // unsure: some forms are reliable only from zone 5; 4 to 8 is the cautious middle
  lp({ id: "kiwifruit", name: "Kiwifruit", latin: "Actinidia deliciosa", climates: ["temperate", "mediterranean", "subtropical"], zones: [7, 9], heightM: 6, crownM: 4, growth: "fast", spacingM: 4, needsPartner: true, partnerGroup: "kiwifruit", bareRoot: true, colors: { leaf: "#5a7a40", blossom: "#f5ece0", blossomSeason: "spring", fruit: "#8a6a3a", fruitSeason: "autumn" }, care: "Plant one male for every few females, and give them a strong trellis or arbor. Water them often.", ...f(7, "food pollinators", "autumn", false) }),
  lp({ id: "runner-bean", name: "Runner bean", latin: "Phaseolus coccineus", climates: ["cold", "temperate"], zones: [3, 10], heightM: 3, crownM: 0.6, growth: "fast", spacingM: 0.2, colors: { leaf: "#5f8a42", blossom: "#d9482f", blossomSeason: "summer", fruit: "#6a8a4a", fruitSeason: "summer" }, care: "Sow the seeds beside a pole or string once the soil is warm.", ...f(7, "food nitrogen pollinators", "summer autumn", true) }), // unsure: an annual in most places, so the zones are the range where the summer is long enough
  lp({ id: "pole-bean", name: "Pole bean", latin: "Phaseolus vulgaris", climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"], zones: [3, 11], heightM: 2.5, crownM: 0.6, growth: "fast", spacingM: 0.15, colors: { leaf: "#5f8a42", blossom: "#f5f2ea", blossomSeason: "summer", fruit: "#6a8a4a", fruitSeason: "summer" }, care: "Sow the seeds beside a pole or string once the soil is warm.", ...f(7, "food nitrogen", "summer autumn", true) }), // unsure: an annual, so the zones are the range where the summer is long enough
  lp({ id: "pea", name: "Garden pea", latin: "Pisum sativum", climates: ["cold", "temperate", "mediterranean"], zones: [2, 10], heightM: 1.5, crownM: 0.3, growth: "fast", spacingM: 0.05, colors: { leaf: "#6f9a48", blossom: "#f5f2ea", blossomSeason: "spring", fruit: "#6a9a4a", fruitSeason: "summer" }, care: "Sow the seeds early in spring beside a trellis or brush, as soon as the soil can be worked.", ...f(7, "food nitrogen", "spring summer", true) }),
  lp({ id: "honeysuckle", name: "Honeysuckle", latin: "Lonicera periclymenum", climates: ["cold", "temperate", "mediterranean"], zones: [5, 9], heightM: 5, crownM: 2, growth: "fast", spacingM: 2, colors: { leaf: "#5f8a42", blossom: "#f2ddb0", blossomSeason: "summer" }, care: `Plant it with its soil by a fence or trellis. Some honeysuckles spread on their own, so ${ASK}`, ...f(7, "scent pollinators wildlife", "", false) }), // unsure: zones 4 to 8 in some lists, 5 to 9 in others; related honeysuckles are weedy in many places
  lp({ id: "jasmine", name: "Jasmine", latin: "Jasminum officinale", climates: ["temperate", "mediterranean", "subtropical", "arid"], zones: [7, 10], heightM: 6, crownM: 3, growth: "medium", spacingM: 2.5, colors: { leaf: "#4f7a3a", blossom: "#fbf6ea", blossomSeason: "summer" }, care: "Plant it with its soil in sun, by a wall or trellis. It scents the air on warm evenings.", ...f(7, "scent pollinators", "", false) }),
  lp({ id: "hyacinth-bean", name: "Hyacinth bean", latin: "Lablab purpureus", climates: ["arid", "subtropical", "tropical", "mediterranean"], zones: [9, 12], heightM: 4, crownM: 1.5, growth: "fast", spacingM: 0.5, colors: { leaf: "#4f7a3a", blossom: "#b49ac9", blossomSeason: "summer", fruit: "#7a3a5a", fruitSeason: "autumn" }, care: `${SOW} Cook the beans well and never eat them raw.`, ...f(7, "food nitrogen pollinators", "autumn", true) }), // unsure: a short lived perennial in frost free zones and an annual elsewhere
  lp({ id: "black-pepper", name: "Black pepper", latin: "Piper nigrum", climates: ["tropical"], zones: [11, 12], heightM: 4, crownM: 1.5, growth: "slow", spacingM: 1.5, evergreen: true, colors: { leaf: "#3f6a40", fruit: "#8a2a2a", fruitSeason: "winter" }, care: "Plant a rooted cutting at the foot of a post or a tree, in rich, damp soil and shade.", ...f(7, "food", "autumn winter", true) }),
  lp({ id: "chayote", name: "Chayote", latin: "Sechium edule", climates: ["subtropical", "tropical"], zones: [9, 12], heightM: 6, crownM: 3, growth: "fast", spacingM: 3, colors: { leaf: "#5f8a42", blossom: "#f0ecd0", blossomSeason: "summer", fruit: "#9ab45a", fruitSeason: "autumn" }, care: "Plant the whole sprouting fruit, on its side, near a strong trellis.", ...f(7, "food pollinators", "autumn winter", false) }), // unsure: zone 9 only with frost cover
  lp({ id: "dragon-fruit", name: "Dragon fruit", latin: "Selenicereus undatus", climates: ["tropical", "subtropical", "arid"], zones: [10, 12], heightM: 3, crownM: 2, growth: "fast", spacingM: 2, evergreen: true, colors: { leaf: "#5f8a50", blossom: "#f5f2ea", blossomSeason: "summer", fruit: "#d02a6a", fruitSeason: "summer" }, care: "Plant a cutting at the foot of a post, in soil that drains well. Keep it out of frost.", ...f(7, "food pollinators", "summer autumn", false) }), // unsure: it takes a short light frost, but zone 10 is the cautious middle

  /* ---- layer 8: mushrooms people grow outdoors (what each grows on is in its care line) ---- */
  lp({ id: "shiitake", name: "Shiitake mushroom", latin: "Lentinula edodes", climates: ["cold", "temperate", "mediterranean", "subtropical"], zones: [4, 10], heightM: 0.15, crownM: 0.4, growth: "medium", spacingM: 0.5, colors: { leaf: "#8a6a4a", fruit: "#8a6a4a", fruitSeason: "autumn" }, care: `It grows on freshly cut hardwood logs, such as oak or alder, that you seed with spawn. ${LOG}`, ...f(8, "food", "spring autumn", true) }), // unsure: a log lasts three to five years; zones follow where hardwood logs can be had
  lp({ id: "oyster-mushroom", name: "Oyster mushroom", latin: "Pleurotus ostreatus", climates: ["cold", "temperate", "mediterranean"], zones: [3, 10], heightM: 0.15, crownM: 0.4, growth: "fast", spacingM: 0.5, colors: { leaf: "#9a9a8a", fruit: "#9a9a8a", fruitSeason: "autumn" }, care: `It grows on straw bales or on hardwood logs and stumps, such as poplar or beech. ${LOG}`, ...f(8, "food", "spring autumn", false) }),
  lp({ id: "summer-oyster", name: "Summer oyster mushroom", latin: "Pleurotus pulmonarius", climates: ["temperate", "mediterranean", "subtropical", "tropical", "arid"], zones: [5, 12], heightM: 0.15, crownM: 0.4, growth: "fast", spacingM: 0.5, colors: { leaf: "#b4a890", fruit: "#b4a890", fruitSeason: "summer" }, care: `It grows on straw or on hardwood logs, and likes warmer weather than the oyster mushroom. ${LOG}`, ...f(8, "food", "summer autumn", false) }),
  lp({ id: "pink-oyster", name: "Pink oyster mushroom", latin: "Pleurotus djamor", climates: ["subtropical", "tropical", "arid"], zones: [9, 12], heightM: 0.15, crownM: 0.4, growth: "fast", spacingM: 0.5, colors: { leaf: "#e0a0a0", fruit: "#e0a0a0", fruitSeason: "summer" }, care: "It likes real heat. It grows on straw or on sawdust blocks, in a damp, shaded spot with plenty of air.", ...f(8, "food", "summer autumn", false) }), // unsure: it fruits only in warm weather; in dry country it needs a shaded, watered corner
  lp({ id: "wine-cap", name: "Wine cap mushroom", latin: "Stropharia rugosoannulata", climates: ["cold", "temperate", "mediterranean", "subtropical", "arid"], zones: [4, 10], heightM: 0.2, crownM: 0.6, growth: "fast", spacingM: 0.6, colors: { leaf: "#9a5a4a", fruit: "#9a5a4a", fruitSeason: "autumn" }, care: "It grows in a bed of fresh hardwood chips, between garden beds or under shrubs. Keep the chips damp and shaded.", ...f(8, "food mulch", "summer autumn", false) }), // unsure: in dry country the bed needs a shaded spot and regular water
  lp({ id: "lions-mane", name: "Lion's mane mushroom", latin: "Hericium erinaceus", climates: ["cold", "temperate", "mediterranean"], zones: [4, 9], heightM: 0.15, crownM: 0.3, growth: "medium", spacingM: 0.5, colors: { leaf: "#f0ead8", fruit: "#f0ead8", fruitSeason: "autumn" }, care: `It grows on hardwood logs or stumps, such as oak or beech. ${LOG}`, ...f(8, "food", "autumn", false) }),
  lp({ id: "nameko", name: "Nameko mushroom", latin: "Pholiota microspora", climates: ["cold", "temperate"], zones: [3, 8], heightM: 0.1, crownM: 0.3, growth: "medium", spacingM: 0.5, colors: { leaf: "#c98a3a", fruit: "#c98a3a", fruitSeason: "autumn" }, care: `It grows on hardwood logs, such as beech or oak. ${LOG}`, ...f(8, "food", "autumn", false) }),
  lp({ id: "wood-ear", name: "Wood ear mushroom", latin: "Auricularia auricula-judae", climates: ["temperate", "mediterranean", "subtropical", "tropical"], zones: [6, 12], heightM: 0.1, crownM: 0.3, growth: "medium", spacingM: 0.5, colors: { leaf: "#5a3a2a", fruit: "#5a3a2a", fruitSeason: "autumn" }, care: `It grows on hardwood logs, such as oak or elder. Dry the caps to keep them. ${LOG}`, ...f(8, "food", "spring summer autumn", true) }),
  lp({ id: "straw-mushroom", name: "Straw mushroom", latin: "Volvariella volvacea", climates: ["tropical", "subtropical"], zones: [10, 12], heightM: 0.12, crownM: 0.3, growth: "fast", spacingM: 0.6, colors: { leaf: "#8a7a6a", fruit: "#8a7a6a", fruitSeason: "summer" }, care: "It grows on a damp bed of rice straw or banana leaf trash, in warm shade. It fruits within a few weeks.", ...f(8, "food mulch", "summer autumn", false) }),
  lp({ id: "king-oyster", name: "King oyster mushroom", latin: "Pleurotus eryngii", climates: ["mediterranean", "arid", "temperate"], zones: [6, 11], heightM: 0.15, crownM: 0.3, growth: "medium", spacingM: 0.5, colors: { leaf: "#b09a7a", fruit: "#b09a7a", fruitSeason: "autumn" }, care: "It grows on straw or sawdust blocks. Keep it damp and out of the afternoon sun.", ...f(8, "food", "spring autumn", false) }), // unsure: a few people grow it outdoors on logs; blocks on straw are the common way

  /* ---- layer 9: water and wet ground ---- */
  lp({ id: "lotus", name: "Lotus", latin: "Nelumbo nucifera", climates: ["temperate", "mediterranean", "subtropical", "tropical", "arid"], zones: [4, 10], heightM: 1.2, crownM: 1.5, growth: "medium", spacingM: 1.5, colors: { leaf: "#5f8a50", blossom: "#e8a0b8", blossomSeason: "summer" }, care: `Plant the tuber in mud under a hand's depth of water, in full sun. It spreads, so ${ASK}`, ...f(9, "food wildlife", "summer autumn", true) }), // unsure: zone 4 only where the roots sit below the ice; 4 to 10 is the cautious middle
  lp({ id: "water-chestnut", name: "Water chestnut", latin: "Eleocharis dulcis", climates: ["subtropical", "tropical"], zones: [8, 12], heightM: 0.9, crownM: 0.5, growth: "medium", spacingM: 0.4, colors: { leaf: "#5f8a50" }, care: "Plant the corms in mud under shallow, warm water, in full sun.", ...f(9, "food wildlife", "autumn winter", false) }), // unsure: zones 8 to 12, with a long warm season needed to fill the corms
  lp({ id: "taro", name: "Taro", latin: "Colocasia esculenta", climates: ["subtropical", "tropical"], zones: [8, 12], heightM: 1.2, crownM: 1, growth: "fast", spacingM: 0.8, colors: { leaf: "#4f8a50" }, care: `Plant a corm in wet mud or very damp ground. Always cook it well before eating. It spreads, so ${ASK}`, ...f(9, "food wildlife", "autumn", false) }), // unsure: zones 8 to 12; it is restricted in some warm regions
  lp({ id: "watercress", name: "Watercress", latin: "Nasturtium officinale", climates: ["cold", "temperate", "mediterranean", "subtropical", "arid"], zones: [4, 9], heightM: 0.3, crownM: 0.4, growth: "fast", spacingM: 0.3, evergreen: true, colors: { leaf: "#4f8a40", blossom: "#f5f2ea", blossomSeason: "spring" }, care: `Root a cutting in slow, shallow, clean water. It spreads, so ${ASK}`, ...f(9, "food pollinators", "spring summer autumn", false) }),
  lp({ id: "cattail", name: "Cattail", latin: "Typha latifolia", climates: ["cold", "temperate", "mediterranean", "subtropical", "arid"], zones: [3, 10], heightM: 2, crownM: 1, growth: "fast", spacingM: 0.8, colors: { leaf: "#6a8a50" }, care: `Plant a piece of root in mud at the water's edge. It spreads fast and can fill a small pond, so ${ASK}`, ...f(9, "food wildlife windbreak", "spring summer autumn", false) }),
  lp({ id: "wild-rice", name: "Wild rice", latin: "Zizania palustris", climates: ["cold", "temperate"], zones: [3, 9], heightM: 2, crownM: 0.6, growth: "fast", spacingM: 0.4, colors: { leaf: "#6a9a50" }, care: "Scatter fresh seed in still or slow, shallow water in autumn. Keep the seed wet until you sow it.", ...f(9, "food wildlife", "autumn", true) }), // unsure: an annual, grown in shallow water that stays cool and clean
  lp({ id: "cranberry", name: "Cranberry", latin: "Vaccinium macrocarpon", climates: ["cold", "temperate"], zones: [2, 6], heightM: 0.2, crownM: 0.6, growth: "slow", spacingM: 0.4, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#f0c8d0", blossomSeason: "summer", fruit: "#a82a30", fruitSeason: "autumn" }, care: "It wants acid, wet soil, such as a boggy corner. Plant it with its soil and keep it damp.", ...f(9, "food ground wildlife", "autumn", true) }), // unsure: zones 2 to 7 in some lists, 2 to 6 is the cautious middle; whole berries keep a few months in the cold
  lp({ id: "arrowhead", name: "Arrowhead", latin: "Sagittaria latifolia", climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"], zones: [3, 10], heightM: 0.8, crownM: 0.6, growth: "medium", spacingM: 0.5, colors: { leaf: "#5f8a50", blossom: "#f5f2ea", blossomSeason: "summer" }, care: "Plant a tuber in mud or shallow water at the edge of a pond.", ...f(9, "food wildlife", "autumn", false) }),
  lp({ id: "rice", name: "Rice", latin: "Oryza sativa", climates: ["subtropical", "tropical", "mediterranean"], zones: [9, 12], heightM: 1.2, crownM: 0.2, growth: "fast", spacingM: 0.2, colors: { leaf: "#6a9a50" }, care: "Sow the seeds in a shallow flooded bed in warm weather, and drain it before harvest.", ...f(9, "food", "autumn", true) }), // unsure: an annual, grown where the season stays warm for four to six months
];

/* ---------------------------------------------------------------------- */
/* annuals and short lived food plants: what a household really grows       */
/* ---------------------------------------------------------------------- */

const CLIM: Record<string, Climate> = { c: "cold", t: "temperate", m: "mediterranean", s: "subtropical", r: "tropical", a: "arid" };
const cl = (letters: string): Climate[] => Array.from(letters).map((k) => CLIM[k]);

const START = "Start seedlings indoors and plant them out once the nights are warm.";
const COOL = "Sow the seeds where they will grow, as soon as the soil can be worked.";
const BROAD = "Scatter the seeds on raked, bare soil and rake them in lightly.";
const COOKED = "Cook dried beans well and never eat them raw.";

/**
 * One annual, biennial or short lived plant, written as a row: its id, name,
 * Latin name, life, layer, climates (c cold, t temperate, m mediterranean,
 * s subtropical, r tropical, a arid), zones, height, crown, spacing, growth,
 * colors, jobs, harvest seasons, keeps, and care. The zones of an annual are
 * the range where its season is long enough.
 */
const yr = (
  id: string,
  name: string,
  latin: string,
  life: Life,
  layer: Layer,
  climates: string,
  zones: [number, number],
  heightM: number,
  crownM: number,
  spacingM: number,
  growth: Plant["growth"],
  colors: Plant["colors"],
  jobs: string,
  harvest: string,
  keeps: boolean,
  care: string,
  annualBelowZone?: number,
): Plant => lp({ id, name, latin, life, climates: cl(climates), zones, heightM, crownM, spacingM, growth, colors, care, ...(annualBelowZone != null ? { annualBelowZone } : {}), ...f(layer, jobs, harvest, keeps) });

// Eggplant, okra, mung bean, sesame, melon and watermelon want a long, hot summer, so their zones begin at 7:
// a summer annual in a warm temperate garden, never a default for a cold zone 3 to 6 one.
const YEARLY: Plant[] = [
  /* ---- layer 4: herbs and tall annuals ---- */
  yr("kale", "Kale", "Brassica oleracea", "biennial", 4, "ctmsa", [2, 10], 0.8, 0.6, 0.45, "fast", { leaf: "#4f7a5a" }, "food", "spring autumn winter", false, "Sow the seeds in spring or late summer. Pick the outer leaves and the center keeps growing."), // unsure: winter picking needs a winter that does not stay frozen, about zone 6 and warmer
  yr("broccoli", "Broccoli", "Brassica oleracea", "annual", 4, "ctmsa", [3, 10], 0.7, 0.7, 0.5, "medium", { leaf: "#5a8a60", blossom: "#e8d03a", blossomSeason: "summer" }, "food pollinators", "summer autumn", false, "Set seedlings out in spring or late summer. Leave a few heads to flower and the bees will find them."),
  yr("cabbage", "Cabbage", "Brassica oleracea", "biennial", 4, "ctmsar", [2, 11], 0.4, 0.6, 0.45, "medium", { leaf: "#7aa87a" }, "food", "summer autumn", true, "Set seedlings out in spring for summer heads, or in midsummer for autumn heads. Late heads keep for months in a cold cellar."), // unsure: late storage cabbage keeps best in a cool, damp cellar
  yr("tomato", "Tomato", "Solanum lycopersicum", "perennial", 4, "ctmsra", [3, 12], 1.5, 0.8, 0.6, "fast", { leaf: "#5f8a42", blossom: "#e8d03a", blossomSeason: "summer", fruit: "#c43d2a", fruitSeason: "summer" }, "food", "summer autumn", false, `${START} Give each one a stake or a cage.`, 10), // a perennial only where it never freezes, zone 10 and warmer; grown as an annual everywhere else
  yr("pepper", "Pepper", "Capsicum annuum", "perennial", 4, "tmsra", [4, 12], 0.8, 0.6, 0.45, "medium", { leaf: "#5f8a42", blossom: "#f5f2ea", blossomSeason: "summer", fruit: "#d9482f", fruitSeason: "summer" }, "food", "summer autumn", false, `${START} Keep the soil damp while the fruit sets.`, 10), // perennial only where it never freezes, zone 10 and warmer; an annual elsewhere
  yr("eggplant", "Eggplant", "Solanum melongena", "perennial", 4, "tmsra", [7, 12], 0.9, 0.8, 0.6, "medium", { leaf: "#6a8a50", blossom: "#b49ac9", blossomSeason: "summer", fruit: "#4a2a5a", fruitSeason: "summer" }, "food pollinators", "summer autumn", false, `${START} It wants a long, warm summer.`, 10), // perennial only where it never freezes, zone 10 and warmer; an annual elsewhere
  yr("tomatillo", "Tomatillo", "Physalis philadelphica", "annual", 4, "tmsa", [4, 11], 1, 1, 0.8, "fast", { leaf: "#6a9a50", blossom: "#e8d03a", blossomSeason: "summer" }, "food pollinators", "summer autumn", false, `${START} Plant a few together, since they set fruit better in company.`),
  yr("okra", "Okra", "Abelmoschus esculentus", "annual", 4, "tmsra", [7, 12], 1.8, 0.7, 0.45, "fast", { leaf: "#5f8a42", blossom: "#f0e6a8", blossomSeason: "summer" }, "food pollinators", "summer autumn", false, `${SOW} It loves heat. Pick the pods small, every day or two.`),
  yr("corn", "Corn", "Zea mays", "annual", 4, "ctmsra", [3, 12], 2.4, 0.6, 0.3, "fast", { leaf: "#6a9a48" }, "food mulch", "summer autumn", true, "Sow the seeds in a block, not one long row, once the soil is warm, so the wind can carry the pollen between plants."), // unsure: 1.8 to 3 m by kind; 2.4 is the cautious middle. Dried corn keeps through winter
  yr("sunflower", "Sunflower", "Helianthus annuus", "annual", 4, "ctmsra", [2, 12], 2.4, 0.6, 0.5, "fast", { leaf: "#5f8a42", blossom: "#e8c43a", blossomSeason: "summer" }, "food pollinators wildlife deep-roots mulch", "autumn", true, `${SOW} Leave a few seed heads for the birds.`), // unsure: 1.5 to 3.5 m by kind; 2.4 is the cautious middle
  yr("amaranth-grain", "Grain amaranth", "Amaranthus cruentus", "annual", 4, "ctmsra", [3, 12], 1.8, 0.6, 0.4, "fast", { leaf: "#7a5a6a", blossom: "#a03a4a", blossomSeason: "summer" }, "food pollinators wildlife", "autumn", true, "Scatter the tiny seeds on bare soil once it is warm and press them in. Cut the seed heads when the first seeds begin to fall."),
  yr("amaranth-greens", "Amaranth greens", "Amaranthus tricolor", "annual", 4, "tmsra", [4, 12], 1.2, 0.5, 0.3, "fast", { leaf: "#8a5a6a" }, "food pollinators", "summer autumn", false, "Scatter the seeds on bare soil once it is warm. Pick the young leaves and cook them."),
  yr("quinoa", "Quinoa", "Chenopodium quinoa", "annual", 4, "ctma", [3, 10], 1.5, 0.5, 0.3, "medium", { leaf: "#8aa860" }, "food wildlife", "autumn", true, "Sow the seeds where they will grow in spring. It likes cool nights and dislikes long, hot, humid spells."),
  yr("buckwheat", "Buckwheat", "Fagopyrum esculentum", "annual", 4, "ctm", [2, 10], 0.8, 0.4, 0.15, "fast", { leaf: "#6f9a48", blossom: "#f5f0f0", blossomSeason: "summer" }, "food pollinators ground", "summer autumn", true, "Scatter the seeds on bare soil once frost has passed. It flowers in about six weeks and the bees love it."),
  yr("barley", "Barley", "Hordeum vulgare", "annual", 4, "ctma", [2, 10], 0.9, 0.3, 0.1, "fast", { leaf: "#8aa860" }, "food mulch", "summer", true, `${BROAD} Cut it when the heads turn gold.`),
  yr("wheat", "Wheat", "Triticum aestivum", "annual", 4, "ctma", [3, 10], 1, 0.3, 0.1, "fast", { leaf: "#8aa860" }, "food mulch", "summer", true, `${BROAD} Sow a winter kind in autumn or a spring kind in spring. Cut it when the heads turn gold.`),
  yr("sorghum", "Sorghum", "Sorghum bicolor", "annual", 4, "msra", [5, 12], 2.4, 0.6, 0.3, "fast", { leaf: "#6a9a50" }, "food mulch wildlife", "autumn", true, `${SOW} It carries on through dry spells.`), // unsure: 1 to 4 m by kind; 2.4 is the cautious middle for a grain kind
  yr("pearl-millet", "Pearl millet", "Pennisetum glaucum", "annual", 4, "msra", [5, 12], 2.2, 0.5, 0.3, "fast", { leaf: "#7aa060" }, "food wildlife", "autumn", true, `${SOW} It grows well in poor, dry soil.`), // unsure: 1 to 3 m by kind; 2.2 is the cautious middle
  yr("fava-bean", "Fava bean", "Vicia faba", "annual", 4, "ctmsa", [2, 10], 1.2, 0.4, 0.15, "fast", { leaf: "#6f9a5a", blossom: "#f5f2ea", blossomSeason: "spring" }, "food nitrogen pollinators", "spring summer", true, `${COOL} ${COOKED}`),
  yr("chickpea", "Chickpea", "Cicer arietinum", "annual", 4, "tmsa", [4, 11], 0.5, 0.3, 0.15, "medium", { leaf: "#6f9a5a" }, "food nitrogen", "summer", true, `Sow the seeds in spring where they will grow. It does well in dry summers. ${COOKED}`),
  yr("lentil", "Lentil", "Lens culinaris", "annual", 4, "ctma", [3, 10], 0.4, 0.2, 0.1, "medium", { leaf: "#7aa060" }, "food nitrogen", "summer", true, `${COOL} ${COOKED}`),
  yr("soybean", "Soybean", "Glycine max", "annual", 4, "tmsr", [4, 12], 0.8, 0.4, 0.1, "medium", { leaf: "#5f8a42" }, "food nitrogen", "summer autumn", true, `${SOW} Pick the green pods to eat fresh, or let them dry on the plant. ${COOKED}`),
  yr("bush-bean", "Bush bean", "Phaseolus vulgaris", "annual", 4, "ctmsra", [3, 12], 0.5, 0.4, 0.1, "fast", { leaf: "#5f8a42", blossom: "#f5f2ea", blossomSeason: "summer" }, "food nitrogen", "summer autumn", true, `${SOW} ${COOKED}`),
  yr("mung-bean", "Mung bean", "Vigna radiata", "annual", 4, "tmsra", [7, 12], 0.6, 0.4, 0.15, "fast", { leaf: "#5f8a42", blossom: "#e8d03a", blossomSeason: "summer" }, "food nitrogen pollinators", "summer autumn", true, `${SOW} ${COOKED}`),
  yr("tepary-bean", "Tepary bean", "Phaseolus acutifolius", "annual", 4, "asm", [7, 12], 0.4, 0.5, 0.15, "fast", { leaf: "#6a9a50" }, "food nitrogen", "summer autumn", true, `Sow the seeds after the last frost. It grows well in heat and needs little water once settled. ${COOKED}`),
  yr("sesame", "Sesame", "Sesamum indicum", "annual", 4, "tmsra", [7, 12], 1.5, 0.4, 0.2, "fast", { leaf: "#6a9a50", blossom: "#f0e0f0", blossomSeason: "summer" }, "food pollinators", "autumn", true, "Sow the seeds once the soil is hot. It handles dry weather well. Cut the stalks when the lower pods turn brown and let them dry."),
  yr("dill", "Dill", "Anethum graveolens", "annual", 4, "ctmsa", [2, 11], 1, 0.4, 0.25, "fast", { leaf: "#7aa860", blossom: "#d9d070", blossomSeason: "summer" }, "food pollinators wildlife", "spring summer autumn", false, "Sow the seeds where they will grow, since it dislikes being moved. Let some flower for the bees. It sows itself."),
  yr("coriander", "Coriander", "Coriandrum sativum", "annual", 4, "ctmsa", [2, 11], 0.5, 0.3, 0.15, "fast", { leaf: "#6f9a48", blossom: "#f5f2ea", blossomSeason: "summer" }, "food pollinators", "spring autumn", false, "Sow the seeds where they will grow in cool weather. It bolts in heat, so sow a little every few weeks."),
  yr("parsley", "Parsley", "Petroselinum crispum", "biennial", 4, "ctmsa", [3, 10], 0.4, 0.3, 0.2, "medium", { leaf: "#4f8a40" }, "food pollinators wildlife", ALL_YEAR, false, "Soak the seeds overnight and sow them where they will grow. It is slow to sprout, so be patient."),
  yr("celery", "Celery", "Apium graveolens", "biennial", 4, "ctm", [3, 10], 0.6, 0.3, 0.25, "medium", { leaf: "#6fa050" }, "food", "summer autumn", false, "Set seedlings out in rich, damp soil. It likes steady water and a little shade at midday."),
  yr("sweet-basil", "Sweet basil", "Ocimum basilicum", "perennial", 4, "ctmsra", [3, 12], 0.6, 0.4, 0.3, "fast", { leaf: "#4f8a40", blossom: "#f2e8f0", blossomSeason: "summer" }, "food pollinators scent pest", "summer autumn", false, `${START} Pinch the flower buds to keep it leafy, or leave some for the bees.`, 10), // perennial only where it never freezes, zone 10 and warmer; an annual elsewhere
  yr("borage", "Borage", "Borago officinalis", "annual", 4, "ctmsa", [2, 11], 0.7, 0.6, 0.4, "fast", { leaf: "#6f9a6a", blossom: "#7a9ad0", blossomSeason: "summer" }, "food pollinators pest", "summer", false, "Sow the seeds where they will grow. The blue flowers are edible and the bees love them. It sows itself freely."),
  yr("calendula", "Calendula", "Calendula officinalis", "annual", 4, "ctmsa", [2, 11], 0.5, 0.4, 0.3, "fast", { leaf: "#6f9a48", blossom: "#e8a02a", blossomSeason: "summer" }, "food pollinators", "summer autumn", false, "Sow the seeds where they will grow. Pick the petals for the table and the flowers keep coming."),
  yr("cornflower", "Cornflower", "Centaurea cyanus", "annual", 4, "ctma", [2, 10], 0.7, 0.3, 0.25, "fast", { leaf: "#7a9a7a", blossom: "#6a8ad0", blossomSeason: "summer" }, "food pollinators", "summer", false, "Scatter the seeds in spring on bare soil. The blue petals are edible and the bees visit them."),
  yr("phacelia", "Phacelia", "Phacelia tanacetifolia", "annual", 4, "ctma", [3, 10], 0.7, 0.4, 0.2, "fast", { leaf: "#6f9a5a", blossom: "#9a8ac0", blossomSeason: "summer" }, "pollinators ground wildlife mulch", "", false, "Scatter the seeds on bare soil in spring or autumn. The bees love it, and it can be cut down as mulch."),
  yr("lagos-spinach", "Lagos spinach", "Celosia argentea", "annual", 4, "sra", [9, 12], 1, 0.5, 0.3, "fast", { leaf: "#6a9a50", blossom: "#e8a0b8", blossomSeason: "summer" }, "food pollinators", "summer autumn", false, "Scatter the seeds on bare soil once it is warm. Pick the young leaves and cook them."),
  yr("jute-mallow", "Jute mallow", "Corchorus olitorius", "annual", 4, "sra", [9, 12], 1.5, 0.5, 0.3, "fast", { leaf: "#5f8a42", blossom: "#e8d03a", blossomSeason: "summer" }, "food", "summer autumn", false, `${SOW} Pick the young leaves and cook them. They turn silky in a soup.`),
  yr("chicory", "Chicory", "Cichorium intybus", "perennial", 4, "ctma", [3, 9], 1.2, 0.6, 0.4, "medium", { leaf: "#6f9a48", blossom: "#7a9ad0", blossomSeason: "summer" }, "food deep-roots pollinators", "spring autumn winter", false, "Sow the seeds in spring. The taproot goes deep, and the leaves are best picked young, since they turn bitter."),
  yr("bunching-onion", "Bunching onion", "Allium fistulosum", "perennial", 4, "ctmsra", [3, 11], 0.5, 0.2, 0.15, "fast", { leaf: "#6f9a48", blossom: "#f2ead8", blossomSeason: "summer" }, "food pest pollinators", ALL_YEAR, false, "Plant a clump with its soil or sow the seeds. Cut the green stems and the clump grows back."),
  yr("garlic-chives", "Garlic chives", "Allium tuberosum", "perennial", 4, "ctmsar", [3, 10], 0.5, 0.3, 0.2, "fast", { leaf: "#6f9a48", blossom: "#f5f2ea", blossomSeason: "summer" }, "food pest pollinators", "spring summer autumn", false, `Plant a clump with its soil. It sows itself freely, so ${ASK}`),
  yr("asparagus", "Asparagus", "Asparagus officinalis", "perennial", 4, "ctma", [3, 9], 1.5, 0.8, 0.4, "medium", { leaf: "#6f9a48" }, "food", "spring", false, "Plant the crowns in a trench in early spring. Wait two years before picking more than a few spears."),
  yr("globe-artichoke", "Globe artichoke", "Cynara cardunculus", "perennial", 4, "tms", [7, 10], 1.5, 1.2, 1, "medium", { leaf: "#8a9a7a", blossom: "#9b8ab8", blossomSeason: "summer" }, "food pollinators", "spring autumn", false, "Plant a young offshoot with its soil in full sun. Cut the buds before they open, and leave a few to flower for the bees."), // unsure: zones 6 to 9 in some lists and 7 to 10 in others; 7 to 10 is the cautious middle

  /* ---- layer 5: low leafy greens, sprawlers and edible flowers ---- */
  yr("lettuce", "Lettuce", "Lactuca sativa", "annual", 5, "ctmsa", [2, 10], 0.3, 0.3, 0.25, "fast", { leaf: "#6fa050" }, "food", "spring summer autumn", false, "Sow the seeds in cool weather, spring or autumn, and keep them damp. Give it afternoon shade in summer."),
  yr("spinach", "Spinach", "Spinacia oleracea", "annual", 5, "ctmsa", [2, 9], 0.25, 0.25, 0.12, "fast", { leaf: "#4f8a40" }, "food", "spring autumn", false, "Sow the seeds in cool weather, early spring or autumn. It bolts when the days turn long and hot."),
  yr("arugula", "Arugula", "Eruca vesicaria", "annual", 5, "ctmsa", [2, 10], 0.3, 0.25, 0.12, "fast", { leaf: "#5f8a42", blossom: "#f5f2ea", blossomSeason: "spring" }, "food pollinators", "spring autumn", false, "Sow the seeds in cool weather and pick the young leaves. Let some flower for the bees."),
  yr("chard", "Chard", "Beta vulgaris", "biennial", 5, "ctmsa", [3, 10], 0.5, 0.4, 0.3, "medium", { leaf: "#4f8a40" }, "food", "spring summer autumn", false, "Sow the seeds where they will grow and pick the outer leaves. It keeps giving through the summer."),
  yr("mustard-greens", "Mustard greens", "Brassica juncea", "annual", 5, "ctmsra", [2, 12], 0.4, 0.3, 0.2, "fast", { leaf: "#5f8a42", blossom: "#e8d03a", blossomSeason: "spring" }, "food pollinators", "spring autumn", false, "Sow the seeds in cool weather and pick the young leaves. Let some flower for the bees."),
  yr("bok-choy", "Bok choy", "Brassica rapa", "annual", 5, "ctmsra", [3, 12], 0.3, 0.3, 0.2, "fast", { leaf: "#5f9a50" }, "food", "spring autumn", false, "Sow the seeds in cool weather, or in the cooler months where it is warm. Cut the whole head or the outer leaves."),
  yr("kohlrabi", "Kohlrabi", "Brassica oleracea", "annual", 5, "ctm", [2, 10], 0.3, 0.3, 0.2, "medium", { leaf: "#6a9a70" }, "food", "spring autumn", false, "Sow the seeds in cool weather and pick the round stems when they are as big as a fist."),
  yr("summer-squash", "Summer squash", "Cucurbita pepo", "annual", 5, "ctmsra", [3, 12], 0.6, 1.2, 0.9, "fast", { leaf: "#4f7a3a", blossom: "#e8b03a", blossomSeason: "summer", fruit: "#6a8a3a", fruitSeason: "summer" }, "food ground pollinators", "summer autumn", false, "Sow the seeds on a mound of compost once the soil is warm. Pick the fruit young and often."),
  yr("watermelon", "Watermelon", "Citrullus lanatus", "annual", 5, "tmsra", [7, 12], 0.3, 3, 1.5, "fast", { leaf: "#5f8a42", blossom: "#e8d03a", blossomSeason: "summer" }, "food ground pollinators", "summer", false, "Sow the seeds on a mound of compost once the soil is hot, and give it room to sprawl."),
  yr("melon", "Melon", "Cucumis melo", "annual", 5, "tmsra", [7, 12], 0.3, 2.5, 1.2, "fast", { leaf: "#5f8a42", blossom: "#e8d03a", blossomSeason: "summer" }, "food ground pollinators", "summer autumn", false, "Sow the seeds on a mound of compost once the soil is hot, and give it room to sprawl."),
  yr("nasturtium", "Nasturtium", "Tropaeolum majus", "perennial", 5, "ctmsa", [2, 12], 0.3, 0.6, 0.4, "fast", { leaf: "#5f8a42", blossom: "#e8802a", blossomSeason: "summer" }, "food pollinators pest ground", "summer autumn", false, "Sow the large seeds where they will grow. The leaves and flowers are edible and it trails along the ground.", 10), // a perennial only where it never freezes; an annual elsewhere
  yr("marigold", "Marigold", "Tagetes tenuifolia", "annual", 5, "ctmsra", [2, 12], 0.3, 0.3, 0.25, "fast", { leaf: "#5f8a42", blossom: "#e8a02a", blossomSeason: "summer" }, "food pollinators pest", "summer autumn", false, "Sow the seeds or set seedlings out once frost has passed. Growers plant it among vegetables for its strong scent."), // unsure: only some marigolds are grown to eat, so the seed packet should say it is a culinary kind
  yr("heartsease", "Heartsease", "Viola tricolor", "biennial", 5, "ctma", [3, 9], 0.2, 0.25, 0.2, "fast", { leaf: "#5f8a42", blossom: "#8a6ab0", blossomSeason: "spring" }, "food pollinators ground", "spring summer", false, "Scatter the seeds in autumn or spring. The small flowers are edible and it sows itself gently."),
  yr("sweet-alyssum", "Sweet alyssum", "Lobularia maritima", "annual", 5, "ctmsa", [2, 11], 0.15, 0.3, 0.2, "fast", { leaf: "#6f9a5a", blossom: "#f5f2ea", blossomSeason: "summer" }, "pollinators ground", "", false, "Scatter the seeds on bare soil. It makes a low carpet of tiny white flowers that small beneficial insects visit."),
  yr("peanut", "Peanut", "Arachis hypogaea", "annual", 5, "msra", [7, 12], 0.4, 0.5, 0.25, "medium", { leaf: "#5f8a42", blossom: "#e8c43a", blossomSeason: "summer" }, "food nitrogen ground", "autumn", true, "Sow shelled raw seeds once the soil is warm. The stems push the pods into the soil. Dig them when the leaves turn yellow."),

  /* ---- layer 6: roots and bulbs ---- */
  yr("radish", "Radish", "Raphanus sativus", "annual", 6, "ctmsra", [2, 12], 0.25, 0.15, 0.06, "fast", { leaf: "#6f9a48" }, "food", "spring autumn", false, "Sow the seeds where they will grow. It is ready in about a month, so sow a little every couple of weeks."),
  yr("turnip", "Turnip", "Brassica rapa", "biennial", 6, "ctmsa", [2, 10], 0.3, 0.2, 0.1, "fast", { leaf: "#5f8a42" }, "food", "autumn winter", true, "Sow the seeds in late summer for an autumn crop. The leaves are good to eat too."),
  yr("rutabaga", "Rutabaga", "Brassica napus", "biennial", 6, "ct", [2, 8], 0.35, 0.25, 0.15, "medium", { leaf: "#5f8a50" }, "food", "autumn winter", true, "Sow the seeds in early summer. It sweetens after the first frosts and keeps well in a cool cellar."),
  yr("leek", "Leek", "Allium ampeloprasum", "biennial", 6, "ctmsa", [3, 10], 0.7, 0.15, 0.15, "medium", { leaf: "#5f8a60" }, "food pest", "autumn winter", false, "Set seedlings in a deep hole and let the soil fill in around them. It stands in the ground through a mild winter."),

  /* ---- layer 7: climbers ---- */
  yr("cucumber", "Cucumber", "Cucumis sativus", "annual", 7, "ctmsra", [2, 12], 1.8, 0.5, 0.4, "fast", { leaf: "#4f7a3a", blossom: "#e8d03a", blossomSeason: "summer" }, "food pollinators", "summer", false, "Sow the seeds beside a trellis once the soil is warm. Pick often to keep it going."),
  yr("bitter-melon", "Bitter melon", "Momordica charantia", "annual", 7, "sra", [8, 12], 3, 1, 0.6, "fast", { leaf: "#4f7a3a", blossom: "#e8d03a", blossomSeason: "summer" }, "food pollinators", "summer autumn", false, "Sow the seeds beside a trellis once the soil is hot. Pick the fruit green and young."),
  yr("luffa", "Luffa", "Luffa aegyptiaca", "annual", 7, "msra", [7, 12], 5, 1.5, 0.8, "fast", { leaf: "#4f7a3a", blossom: "#e8d03a", blossomSeason: "summer" }, "food pollinators", "summer autumn", false, "Sow the seeds beside a strong trellis once the soil is hot. Eat the fruit young, like a squash."),
  yr("bottle-gourd", "Bottle gourd", "Lagenaria siceraria", "annual", 7, "msra", [7, 12], 5, 2, 1, "fast", { leaf: "#6a9a50", blossom: "#f5f2ea", blossomSeason: "summer" }, "food pollinators", "summer autumn", false, "Sow the seeds beside a strong trellis once the soil is hot. Pick the fruit young and cook it like a squash."),
  yr("yardlong-bean", "Yard-long bean", "Vigna unguiculata", "annual", 7, "msra", [7, 12], 3, 0.5, 0.25, "fast", { leaf: "#5f8a42", blossom: "#b49ac9", blossomSeason: "summer" }, "food nitrogen pollinators", "summer autumn", true, `Sow the seeds beside a trellis once the soil is hot. ${COOKED}`),
  yr("jicama", "Jicama", "Pachyrhizus erosus", "annual", 7, "sra", [9, 12], 3, 1, 0.3, "fast", { leaf: "#5f8a42", blossom: "#c9a0e0", blossomSeason: "summer" }, "food", "autumn winter", false, "Sow the seeds once the soil is hot, beside a trellis. Eat only the root, and never the pods or seeds."),
  yr("malabar-spinach", "Malabar spinach", "Basella alba", "perennial", 7, "tmsra", [7, 12], 3, 1.2, 0.4, "fast", { leaf: "#4f8a40" }, "food", "summer autumn", false, "Sow the seeds or plant cuttings beside a trellis once it is warm. Pick the leaves and tips and cook them.", 10), // perennial only where it never freezes; an annual elsewhere
];

/* ---------------------------------------------------------------------- */
/* life, light, spreading and family, for every plant                       */
/* ---------------------------------------------------------------------- */

/**
 * How the plants first written live, where it is not "perennial". A second
 * number is the zone below which a perennial is grown as an annual.
 */
const LIFE: Record<string, [Life, number?]> = {
  garlic: ["annual"], // a bulb that is replanted every year, so it is filed by how it is grown
  onion: ["biennial"], // a biennial grown for its first year's bulb
  carrot: ["biennial"],
  beet: ["biennial"],
  parsnip: ["biennial"],
  potato: ["annual"], // a tender perennial that is always planted fresh each year
  daikon: ["annual"],
  pea: ["annual"],
  "runner-bean": ["annual"], // a tender perennial in the warmest zones, grown as an annual almost everywhere
  "pole-bean": ["annual"],
  purslane: ["annual"],
  "winter-squash": ["annual"],
  "tropical-pumpkin": ["annual"],
  cowpea: ["annual"],
  rice: ["annual"],
  "wild-rice": ["annual"],
  roselle: ["perennial", 10], // a short lived perennial where it never freezes, an annual elsewhere
  "pigeon-pea": ["perennial"], // a short lived perennial, kept for a few years where it never freezes (its zones here start at 10)
  "sweet-potato": ["perennial", 10], // a perennial vine where it never freezes, grown as an annual elsewhere
  "hyacinth-bean": ["perennial", 10], // a short lived perennial where it never freezes, an annual elsewhere
  "holy-basil": ["perennial", 10], // a perennial where it never freezes, an annual elsewhere
  ginger: ["perennial", 10], // a perennial where it never freezes, dug each year in cooler zones
  turmeric: ["perennial", 10], // a perennial where it never freezes, dug each year in cooler zones
};

/** Plants that do well with a few hours of shade, so they keep growing as young trees close the sky. */
const PART_SHADE = new Set([
  "lettuce", "spinach", "arugula", "chard", "kale", "mustard-greens", "bok-choy", "radish", "parsley", "coriander", "celery", "chives", "garlic-chives", "bunching-onion",
  "sorrel", "lovage", "mint", "lemon-balm", "sweet-violet", "heartsease", "wild-strawberry", "comfrey", "rhubarb", "currant", "gooseberry", "elderberry", "serviceberry",
  "raspberry", "blueberry", "rabbiteye-blueberry", "ginger", "turmeric", "arrowroot", "culantro", "gotu-kola", "pea", "fava-bean", "chicory", "dandelion", "wild-rice",
  "shiitake", "oyster-mushroom", "summer-oyster", "pink-oyster", "wine-cap", "lions-mane", "nameko", "wood-ear", "straw-mushroom", "king-oyster", "tea", "roman-chamomile", "winter-savory",
]);

/** Plants that spread by roots or seed hard enough to take a small patch: the ones whose care line already sends a guest to a local nursery, and a few more. */
const SPREADS = new Set([
  "mint", "lemon-balm", "jerusalem-artichoke", "yarrow", "goji", "honeysuckle", "lotus", "taro", "watercress", "cattail", "gotu-kola", "prickly-pear", "agave", "sweet-violet",
  "siberian-pea-shrub", "sea-buckthorn", "dandelion", "sorrel", "purslane", "garlic-chives", "bird-cherry", "arrowhead", "wild-rice",
]);

/** The botanical family of each genus in the library (APG IV), so every plant gets its family from the first word of its Latin name. */
const FAMILY_OF_GENUS: Record<string, string> = {
  Pinus: "Pinaceae", Cedrus: "Pinaceae", Quercus: "Fagaceae", Castanea: "Fagaceae", Ulmus: "Ulmaceae", Acer: "Sapindaceae", Tilia: "Malvaceae", Ceiba: "Malvaceae", Theobroma: "Malvaceae",
  Hibiscus: "Malvaceae", Abelmoschus: "Malvaceae", Corchorus: "Malvaceae", Betula: "Betulaceae", Alnus: "Betulaceae", Corylus: "Betulaceae", Juglans: "Juglandaceae", Carya: "Juglandaceae",
  Sorbus: "Rosaceae", Crataegus: "Rosaceae", Prunus: "Rosaceae", Rubus: "Rosaceae", Amelanchier: "Rosaceae", Fragaria: "Rosaceae", Malus: "Rosaceae", Pyrus: "Rosaceae", Eriobotrya: "Rosaceae",
  Ribes: "Grossulariaceae", Syringa: "Oleaceae", Olea: "Oleaceae", Jasminum: "Oleaceae", Vaccinium: "Ericaceae", Arbutus: "Ericaceae", Hippophae: "Elaeagnaceae", Elaeagnus: "Elaeagnaceae",
  Symphytum: "Boraginaceae", Borago: "Boraginaceae", Phacelia: "Boraginaceae", Allium: "Amaryllidaceae", Thymus: "Lamiaceae", Origanum: "Lamiaceae", Lavandula: "Lamiaceae", Salvia: "Lamiaceae",
  Mentha: "Lamiaceae", Melissa: "Lamiaceae", Ocimum: "Lamiaceae", Satureja: "Lamiaceae", Ceratonia: "Fabaceae", Cajanus: "Fabaceae", Arachis: "Fabaceae", Gliricidia: "Fabaceae",
  Prosopis: "Fabaceae", Parkinsonia: "Fabaceae", Tamarindus: "Fabaceae", Caragana: "Fabaceae", Trifolium: "Fabaceae", Vigna: "Fabaceae", Phaseolus: "Fabaceae", Pisum: "Fabaceae",
  Lablab: "Fabaceae", Vicia: "Fabaceae", Cicer: "Fabaceae", Lens: "Fabaceae", Glycine: "Fabaceae", Pachyrhizus: "Fabaceae", Cupressus: "Cupressaceae", Laurus: "Lauraceae", Persea: "Lauraceae",
  Ficus: "Moraceae", Morus: "Moraceae", Artocarpus: "Moraceae", Punica: "Lythraceae", Vitis: "Vitaceae", Macadamia: "Proteaceae", Citrus: "Rutaceae", Morella: "Myricaceae",
  Ipomoea: "Convolvulaceae", Cymbopogon: "Poaceae", Oryza: "Poaceae", Zizania: "Poaceae", Zea: "Poaceae", Sorghum: "Poaceae", Pennisetum: "Poaceae", Hordeum: "Poaceae", Triticum: "Poaceae",
  Musa: "Musaceae", Carica: "Caricaceae", Passiflora: "Passifloraceae", Mangifera: "Anacardiaceae", Pistacia: "Anacardiaceae", Coffea: "Rubiaceae", Ananas: "Bromeliaceae",
  Moringa: "Moringaceae", Phoenix: "Arecaceae", Ziziphus: "Rhamnaceae", Sambucus: "Adoxaceae", Lycium: "Solanaceae", Solanum: "Solanaceae", Capsicum: "Solanaceae", Physalis: "Solanaceae",
  Myrtus: "Myrtaceae", Acca: "Myrtaceae", Capparis: "Capparaceae", Opuntia: "Cactaceae", Selenicereus: "Cactaceae", Camellia: "Theaceae", Malpighia: "Malpighiaceae",
  Cnidoscolus: "Euphorbiaceae", Manihot: "Euphorbiaceae", Rheum: "Polygonaceae", Rumex: "Polygonaceae", Fagopyrum: "Polygonaceae", Levisticum: "Apiaceae", Eryngium: "Apiaceae",
  Centella: "Apiaceae", Daucus: "Apiaceae", Pastinaca: "Apiaceae", Anethum: "Apiaceae", Coriandrum: "Apiaceae", Petroselinum: "Apiaceae", Apium: "Apiaceae",
  Achillea: "Asteraceae", Taraxacum: "Asteraceae", Chamaemelum: "Asteraceae", Helianthus: "Asteraceae", Calendula: "Asteraceae", Centaurea: "Asteraceae", Cichorium: "Asteraceae",
  Cynara: "Asteraceae", Tagetes: "Asteraceae", Lactuca: "Asteraceae", Aloe: "Asphodelaceae", Agave: "Asparagaceae", Asparagus: "Asparagaceae", Viola: "Violaceae",
  Portulaca: "Portulacaceae", Cucurbita: "Cucurbitaceae", Sechium: "Cucurbitaceae", Cucumis: "Cucurbitaceae", Citrullus: "Cucurbitaceae", Momordica: "Cucurbitaceae", Luffa: "Cucurbitaceae",
  Lagenaria: "Cucurbitaceae", Beta: "Amaranthaceae", Spinacia: "Amaranthaceae", Amaranthus: "Amaranthaceae", Chenopodium: "Amaranthaceae", Celosia: "Amaranthaceae",
  Raphanus: "Brassicaceae", Brassica: "Brassicaceae", Eruca: "Brassicaceae", Lobularia: "Brassicaceae", Nasturtium: "Brassicaceae", Zingiber: "Zingiberaceae", Curcuma: "Zingiberaceae",
  Maranta: "Marantaceae", Actinidia: "Actinidiaceae", Lonicera: "Caprifoliaceae", Piper: "Piperaceae", Nelumbo: "Nelumbonaceae", Eleocharis: "Cyperaceae", Colocasia: "Araceae",
  Typha: "Typhaceae", Sagittaria: "Alismataceae", Tropaeolum: "Tropaeolaceae", Sesamum: "Pedaliaceae", Basella: "Basellaceae",
  Lentinula: "Omphalotaceae", Pleurotus: "Pleurotaceae", Stropharia: "Strophariaceae", Pholiota: "Strophariaceae", Hericium: "Hericiaceae", Auricularia: "Auriculariaceae", Volvariella: "Pluteaceae",
};

/** The family of a plant, from its Latin name. Throws for a genus the table does not know, so a new plant cannot go in without one. */
function familyOf(id: string, latin: string | undefined): string {
  const genus = (latin ?? "").split(" ")[0];
  const family = FAMILY_OF_GENUS[genus];
  if (!family) throw new Error(`plants: ${id} has no family for the genus "${genus}"`);
  return family;
}

/**
 * The plants that the books themselves give to the Sun and the Moon. In the
 * chapters added to Book 1 in 2021 a boy reads two lists from a computer, and
 * says that science does not confirm them. Where these lists name a plant they
 * count, and the herbal below is only asked about the others. (His pine is our
 * stone pine. The Siberian cedar is a tree of its own in the books.)
 */
export const RULING_STORY = "Book 1, Anastasia, the chapters added in 2021";
const STORY: Partial<Record<RulingId, string[]>> = {
  sun: ["sunflower", "dandelion", "calendula", "mint", "walnut", "orange", "stone-pine"],
  moon: ["watermelon", "melon", "cabbage", "purslane", "apple", "sweet-violet", "sea-buckthorn", "lotus"],
};

/**
 * The body that rules each plant, by plant id, as Nicholas Culpeper wrote it in
 * his Complete Herbal of 1653 (public domain; Project Gutenberg number 49513,
 * checked entry by entry in December 2026). He differs from the story about
 * four of its plants, and there the story counts: he gives the mint, the apple
 * and the violet to Venus, and the dandelion to Jupiter. Under each herb he says whose
 * "dominion" it stands in. A plant is here only when he names that same plant:
 * one he does not know (pepper, roselle, holy basil), one he leaves without a
 * body (raspberry, currant), and one that only shares a family with a plant of
 * his (bunching onion, garlic chives, sugar maple) has no tag. His names
 * for some of them: marigold is our calendula, cives are chives, coleworts are
 * kale, balm is lemon balm, succory is chicory, blue-bottle
 * is the cornflower, woodbine is honeysuckle, meadow trefoil is clover, French
 * beans are the pole, bush and runner beans, wild marjoram is oregano, and the
 * red beet is Saturn's while the white one is Jupiter's.
 */
export const RULING_SOURCE = "Nicholas Culpeper, The Complete Herbal, 1653";
const RULES: Record<RulingId, string[]> = {
  sun: ["bay-laurel", "rosemary", "creeping-rosemary", "lovage", "grape"],
  moon: ["kale", "cucumber", "lettuce", "watercress"],
  mercury: ["parsley", "dill", "oregano", "lavender", "hazel", "black-mulberry", "honeysuckle", "white-clover", "winter-savory"],
  venus: [
    "thyme", "yarrow", "sorrel", "wild-strawberry", "gooseberry", "elderberry", "birch",
    "pear", "peach", "sweet-cherry", "sour-cherry", "european-plum",
    "parsnip", "globe-artichoke", "wheat", "chickpea", "fava-bean", "pole-bean", "bush-bean", "runner-bean",
  ],
  mars: ["garlic", "onion", "chives", "radish", "sweet-basil", "hawthorn", "rhubarb"],
  jupiter: ["oak", "sweet-chestnut", "fig", "sage", "lemon-balm", "borage", "chicory", "asparagus"],
  saturn: ["comfrey", "elm", "beet", "barley", "cornflower", "heartsease"],
};
const byPlant = (lists: Partial<Record<RulingId, string[]>>) => Object.fromEntries((Object.entries(lists) as [RulingId, string[]][]).flatMap(([body, ids]) => ids.map((id) => [id, body]))) as Record<string, RulingId>;
/** the books' own plants first, then the herbal's */
export const RULED_IN_STORY = byPlant(STORY);
export const RULED_BY: Record<string, RulingId> = { ...byPlant(RULES), ...RULED_IN_STORY };

/** The whole library: the first plants of each climate, then the food forest additions, then the annuals. */
export const PLANTS: Plant[] = [
  ...CORE.map((p): Plant => {
    const forest = FOREST[p.id];
    if (!forest) throw new Error(`plants: ${p.id} has no layer`);
    return { ...p, roles: [...p.roles, "layer-plant" as ItemRole], ...forest, life: "perennial", family: "", light: "sun" };
  }),
  ...MORE,
  ...YEARLY,
].map((p): Plant => {
  const [life, annualBelowZone] = LIFE[p.id] ?? [p.life, p.annualBelowZone];
  return {
    ...p,
    life,
    ...(annualBelowZone != null ? { annualBelowZone } : {}),
    family: familyOf(p.id, p.latin),
    light: PART_SHADE.has(p.id) ? "part" : "sun",
    ...(SPREADS.has(p.id) ? { spreads: true } : {}),
    ...(RULED_BY[p.id] ? { ruling: RULED_BY[p.id], ruledIn: RULED_IN_STORY[p.id] ? ("story" as const) : ("herbal" as const) } : {}),
  };
});

/** Plants that feed the soil around them (nitrogen fixers), preferred on the windy side and as companions. */
export const NITROGEN_FIXERS = new Set([
  "alder", "italian-alder", "sea-buckthorn", "goumi", "wax-myrtle", "pigeon-pea", "gliricidia", "perennial-peanut", "mesquite",
]);

/**
 * The plants closest to the books first, then the rest. `plantsFor` sorts by the place
 * an id has in its climate's list; anything unlisted follows in library order.
 */
export const CLIMATE_FIRST: Record<Climate, string[]> = {
  cold: [
    "siberian-cedar", "oak", "maple", "linden", "birch",
    "raspberry", "gooseberry", "currant", "lilac", "bird-cherry", "rowan", "alder", "serviceberry", "hawthorn", "hazel", "sea-buckthorn", "blueberry",
    "wild-strawberry", "comfrey", "chives", "thyme",
    "apple", "pear", "sour-cherry", "european-plum",
  ],
  temperate: [
    "siberian-cedar", "oak", "elm", "maple", "linden", "birch", "walnut", "cedar-of-lebanon",
    "raspberry", "gooseberry", "currant", "lilac", "rowan", "hawthorn", "bird-cherry", "alder", "italian-alder", "hazel", "serviceberry", "goumi", "sea-buckthorn", "blueberry",
    "wild-strawberry", "comfrey", "chives", "thyme", "oregano",
    "apple", "pear", "sour-cherry", "european-plum", "sweet-cherry", "japanese-plum", "peach", "apricot", "grape",
  ],
  mediterranean: [
    "olive", "carob", "holm-oak", "cedar-of-lebanon", "walnut",
    "italian-cypress", "bay-laurel", "strawberry-tree", "italian-alder", "loquat",
    "rosemary", "lavender", "pomegranate", "fig",
    "thyme", "oregano", "wild-strawberry", "comfrey", "chives",
    "almond", "apricot", "peach", "orange", "lemon", "pistachio", "date-palm", "black-mulberry", "grape",
  ],
  subtropical: [
    "southern-live-oak", "pecan", "macadamia", "mango",
    "wax-myrtle", "loquat", "italian-cypress", "moringa",
    "pigeon-pea", "passion-fruit", "rabbiteye-blueberry",
    "perennial-peanut", "sweet-potato", "lemongrass",
    "orange", "lemon", "avocado", "papaya", "banana", "fig", "pomegranate",
  ],
  tropical: [
    "mango", "ceiba", "breadfruit", "macadamia",
    "gliricidia", "moringa", "pigeon-pea", "coffee", "passion-fruit",
    "pineapple", "sweet-potato", "perennial-peanut", "lemongrass",
    "avocado", "papaya", "cacao", "banana",
  ],
  arid: [
    "mesquite", "palo-verde", "olive", "carob", "date-palm",
    "italian-cypress", "jujube",
    "rosemary", "lavender", "pomegranate", "fig",
    "thyme", "oregano",
    "almond", "apricot", "pistachio", "black-mulberry", "grape",
  ],
};

/** The same for the orchard, where a walnut or a hazel should come after the fruit trees. */
export const ORCHARD_FIRST: Record<Climate, string[]> = {
  cold: ["apple", "pear", "sour-cherry", "european-plum", "hazel"],
  temperate: ["apple", "pear", "sour-cherry", "european-plum", "sweet-cherry", "japanese-plum", "peach", "apricot", "hazel", "walnut"],
  mediterranean: ["olive", "fig", "pomegranate", "almond", "apricot", "peach", "orange", "lemon", "loquat", "pistachio", "walnut"],
  subtropical: ["orange", "lemon", "loquat", "avocado", "papaya", "fig", "pomegranate", "banana", "pecan", "macadamia"],
  tropical: ["avocado", "papaya", "cacao", "banana", "breadfruit", "mango", "macadamia"],
  arid: ["olive", "fig", "pomegranate", "almond", "apricot", "pistachio", "jujube", "black-mulberry", "date-palm"],
};

/** Words that stay capitalized at the front of a name in the middle of a sentence. */
const PROPER = /^(Siberian|European|Japanese|Italian|Asian|American|English|Roman|Jerusalem|Lagos|Malabar)\b/;

/** A name as it reads inside a sentence: "birch", "Siberian cedar", "cedar of Lebanon". */
export function plantWord(plant: Pick<Plant, "name">): string {
  return PROPER.test(plant.name) ? plant.name : plant.name.charAt(0).toLowerCase() + plant.name.slice(1);
}

const PLURALS: Record<string, string> = {
  "cedar-of-lebanon": "cedars of Lebanon",
  comfrey: "comfrey plants",
  chives: "clumps of chives",
  lemongrass: "lemongrass plants",
  mango: "mangoes",
  "sweet-potato": "sweet potato vines",
  "wild-strawberry": "wild strawberry plants",
  thyme: "thyme plants",
  oregano: "oregano plants",
  lavender: "lavender plants",
  rosemary: "rosemary plants",
  "perennial-peanut": "perennial peanut plants",
  "passion-fruit": "passion fruit vines",
  pineapple: "pineapple plants",
  grape: "grapevines",
  "date-palm": "date palms",
  "pigeon-pea": "pigeon pea plants",
  coffee: "coffee plants",
  cacao: "cacao trees",
  breadfruit: "breadfruit trees",
  papaya: "papaya trees",
  banana: "banana plants",
  "sea-buckthorn": "sea buckthorns",
  garlic: "garlic plants",
  potato: "potatoes",
  rhubarb: "rhubarb plants",
  lovage: "lovage plants",
  sage: "sage plants",
  mint: "mint plants",
  yarrow: "yarrow plants",
  sorrel: "sorrel plants",
  "lemon-balm": "lemon balm plants",
  "aloe-vera": "aloe vera plants",
  "holy-basil": "holy basil plants",
  culantro: "culantro plants",
  purslane: "purslane plants",
  "gotu-kola": "gotu kola plants",
  "white-clover": "white clover plants",
  "roman-chamomile": "chamomile plants",
  "winter-savory": "winter savory plants",
  "creeping-rosemary": "creeping rosemary plants",
  ginger: "ginger plants",
  turmeric: "turmeric plants",
  cassava: "cassava plants",
  arrowroot: "arrowroot plants",
  kiwifruit: "kiwifruit vines",
  "black-pepper": "black pepper vines",
  "dragon-fruit": "dragon fruit vines",
  "pole-bean": "pole bean plants",
  "runner-bean": "runner bean plants",
  "hyacinth-bean": "hyacinth bean vines",
  pea: "pea plants",
  honeysuckle: "honeysuckle vines",
  jasmine: "jasmine vines",
  watercress: "watercress plants",
  "wild-rice": "wild rice plants",
  rice: "rice plants",
  taro: "taro plants",
  lotus: "lotus plants",
  tea: "tea plants",
  roselle: "roselle plants",
  chaya: "chaya plants",
  "winter-squash": "winter squash plants",
  "tropical-pumpkin": "tropical pumpkin plants",
  cowpea: "cowpea plants",
  daikon: "daikon radishes",
};

/** The plural as it reads in a sentence: "birches", "cherries", "hazels". */
export function plantPlural(plant: Pick<Plant, "id" | "name">): string {
  const given = PLURALS[plant.id];
  if (given) return given;
  const w = plantWord(plant);
  if (/[^aeiou]y$/.test(w)) return `${w.slice(0, -1)}ies`;
  if (/(s|x|ch|sh)$/.test(w)) return `${w}es`;
  return `${w}s`;
}

/** The family-tree word: "cedar" for Siberian cedar, "oak" for southern live oak. */
export function plantShort(plant: Pick<Plant, "name">): string {
  const words = plant.name.split(/\s+/);
  if (/ of /.test(plant.name)) return words[0].toLowerCase();
  return words[words.length - 1].toLowerCase();
}

const BY_ID = new Map(PLANTS.map((p) => [p.id, p]));
export const plantById = (id: string | undefined): Plant | undefined => (id ? BY_ID.get(id) : undefined);

/* ---------------------------------------------------------------------- */
/* a few plants of each layer, for this land                                */
/* ---------------------------------------------------------------------- */

/**
 * The plants each climate names first for a layer, the familiar ones before
 * the rare. Only the plants of a layer that suit the land are shown, so a long
 * list is fine. In the cold and temperate climates the food that stores
 * through winter comes early.
 */
const HINT_FIRST: Record<Climate, string[]> = {
  cold: [
    "oak", "linden", "maple", "siberian-cedar",
    "apple", "pear", "sour-cherry", "european-plum",
    "currant", "gooseberry", "hazel", "sea-buckthorn",
    "comfrey", "rhubarb", "lovage", "chives",
    "wild-strawberry", "white-clover", "thyme", "lingonberry",
    "garlic", "potato", "carrot", "parsnip",
    "hardy-kiwi", "runner-bean", "pea", "pole-bean",
    "shiitake", "oyster-mushroom", "wine-cap",
    "cattail", "watercress", "wild-rice", "cranberry",
  ],
  temperate: [
    "walnut", "sweet-chestnut", "oak", "linden",
    "apple", "pear", "sour-cherry", "european-plum",
    "currant", "blueberry", "hazel", "elderberry",
    "comfrey", "rhubarb", "mint", "sage",
    "wild-strawberry", "white-clover", "thyme", "oregano",
    "garlic", "potato", "carrot", "parsnip",
    "grape", "hardy-kiwi", "pole-bean", "runner-bean",
    "shiitake", "wine-cap", "oyster-mushroom",
    "watercress", "cattail", "arrowhead", "wild-rice",
  ],
  mediterranean: [
    "walnut", "holm-oak", "carob", "stone-pine",
    "olive", "fig", "almond", "orange",
    "pomegranate", "rosemary", "myrtle", "caper",
    "sage", "chives", "comfrey", "mint",
    "thyme", "oregano", "wild-strawberry", "winter-savory",
    "garlic", "onion", "carrot", "potato",
    "grape", "kiwifruit", "pole-bean", "pea",
    "oyster-mushroom", "king-oyster", "shiitake",
    "watercress", "cattail", "arrowhead", "lotus",
  ],
  subtropical: [
    "pecan", "macadamia", "southern-live-oak", "carob",
    "avocado", "orange", "lemon", "loquat", "fig",
    "rabbiteye-blueberry", "pomegranate", "feijoa", "acerola",
    "holy-basil", "mint", "tomato", "aloe-vera",
    "perennial-peanut", "white-clover", "tropical-pumpkin", "purslane",
    "sweet-potato", "ginger", "turmeric", "carrot",
    "passion-fruit", "kiwifruit", "chayote", "pole-bean",
    "shiitake", "wine-cap", "wood-ear",
    "taro", "water-chestnut", "lotus", "watercress",
  ],
  tropical: [
    "mango", "breadfruit", "tamarind", "ceiba",
    "papaya", "banana", "cacao", "moringa",
    "coffee", "pigeon-pea", "acerola", "chaya",
    "lemongrass", "pineapple", "holy-basil", "culantro",
    "tropical-pumpkin", "gotu-kola", "cowpea", "mustard-greens",
    "sweet-potato", "ginger", "cassava", "turmeric", "arrowroot",
    "passion-fruit", "black-pepper", "dragon-fruit", "chayote",
    "pink-oyster", "straw-mushroom", "summer-oyster", "wood-ear",
    "taro", "water-chestnut", "rice",
  ],
  arid: [
    "date-palm", "carob", "italian-cypress",
    "olive", "fig", "pistachio", "jujube", "almond",
    "pomegranate", "goji", "caper", "rosemary",
    "yarrow", "aloe-vera", "agave", "tepary-bean",
    "thyme", "oregano", "winter-savory", "purslane",
    "garlic", "onion", "carrot", "beet",
    "grape", "pole-bean", "hyacinth-bean", "cucumber",
    "king-oyster", "wine-cap", "summer-oyster",
    "cattail", "watercress", "arrowhead", "lotus",
  ],
};

/** A plant's name as a layer hint says it: a mushroom without the word "mushroom". */
const hintWord = (p: Plant) => plantWord(p).replace(/ mushroom$/, "");

/**
 * The plants of one food forest layer to name for this land, best known first:
 * the climate's own hint list, then its other first choices, then the rest of
 * the library, keeping only plants that suit the land's climate and zone.
 * Never empty: where nothing of a layer suits the zone, the climate's plants
 * of that layer stand in.
 */
export function layerHintPlants(layer: Layer, land: { climate: Climate; zone?: number }, count = 4): Plant[] {
  const order = [...HINT_FIRST[land.climate], ...CLIMATE_FIRST[land.climate]];
  const rank = (p: Plant) => {
    const i = order.indexOf(p.id);
    return i < 0 ? 1000 + PLANTS.indexOf(p) : i;
  };
  const ofLayer = PLANTS.filter((p) => p.layer === layer && p.climates.includes(land.climate)).sort((a, b) => rank(a) - rank(b));
  const fit = ofLayer.filter((p) => suitsHere(p, land));
  return (fit.length ? fit : ofLayer).slice(0, count);
}

/** A few plants of this layer that suit the land, as the palette and the naming sheet say them: "Walnut, sweet chestnut, oak, linden". */
export function layerHint(layer: Layer, land: { climate: Climate; zone?: number }): string {
  const text = layerHintPlants(layer, land).map(hintWord).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

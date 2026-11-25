/*
 * The plant library: about 80 plants, picked by role first and climate second.
 * "The great family tree" is Siberian cedar in the cold north, oak or cedar of
 * Lebanon in temperate places, olive or carob around the Mediterranean, ceiba
 * or mango in the tropics. Every figure is a mainstream horticultural one
 * (USDA hardiness zones, mature size of a normal tree on its own roots or a
 * standard rootstock). Where a number is a cautious middle, the line says
 * "unsure". No varieties are named: a gift card says "ask a local nursery".
 * The `Plant` shape and the `plantById` / `PLANTS` exports are the contract.
 */

import type { Climate, ItemRole, Season } from "./types";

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
}

const BARE = "Keep the roots wrapped in damp burlap or moss until it is in the ground.";
const POT = "Plant it with its soil and water it well. Keep it watered through its first two summers.";
const PAIR = "Bring a different variety than its neighbor so both can fruit.";
const FAMILY = ["wild-strawberry", "comfrey", "chives"];

export const PLANTS: Plant[] = [
  /* ---- great and family trees of the cold and temperate north (the books' own list first) ---- */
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
  { id: "caragana", name: "Siberian pea shrub", latin: "Caragana arborescens", roles: ["fence-shrub", "companion"], climates: ["cold", "temperate"], zones: [2, 7], heightM: 4, crownM: 3, growth: "fast", spacingM: 1.5, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#6a8f4a", blossom: "#e8d34a", blossomSeason: "spring" }, care: "Keep the roots damp until it is in the ground. It feeds the soil around it." }, // unsure: it self-seeds on the northern plains, so a local nursery should confirm it is welcome
  { id: "goumi", name: "Goumi", latin: "Elaeagnus multiflora", roles: ["fence-shrub", "berry", "companion"], climates: ["temperate"], zones: [5, 8], heightM: 3, crownM: 3, growth: "medium", spacingM: 2, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#8a9a6a", blossom: "#f0e6c8", blossomSeason: "spring", fruit: "#c0402a", fruitSeason: "summer" }, care: "Plant it with its soil and water it through its first two summers. It feeds the soil around it." }, // unsure: its cousins autumn olive and Russian olive are invasive in North America; goumi is much less so, but a local nursery should confirm

  /* ---- groundcover and small companions ---- */
  { id: "wild-strawberry", name: "Wild strawberry", latin: "Fragaria vesca", roles: ["groundcover"], climates: ["cold", "temperate", "mediterranean"], zones: [4, 9], heightM: 0.2, crownM: 0.4, growth: "fast", spacingM: 0.3, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#5f8a42", blossom: "#f5f2e8", blossomSeason: "spring", fruit: "#c0392b", fruitSeason: "summer" }, care: "Plant it with its soil and keep it watered until it spreads." },
  { id: "comfrey", name: "Comfrey", latin: "Symphytum officinale", roles: ["companion", "groundcover"], climates: ["cold", "temperate", "mediterranean"], zones: [3, 9], heightM: 1, crownM: 1, growth: "fast", spacingM: 0.6, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#4f7a3a", blossom: "#b49ac9", blossomSeason: "summer" }, care: "A piece of root is enough. It will grow." },
  { id: "chives", name: "Chives", latin: "Allium schoenoprasum", roles: ["companion"], climates: ["cold", "temperate", "mediterranean"], zones: [3, 9], heightM: 0.4, crownM: 0.3, growth: "fast", spacingM: 0.3, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#6f9a4a", blossom: "#b79ac4", blossomSeason: "spring" }, care: "Bring a clump with its soil. It can be divided later." },
  { id: "thyme", name: "Creeping thyme", latin: "Thymus serpyllum", roles: ["groundcover", "companion"], climates: ["cold", "temperate", "mediterranean", "arid"], zones: [4, 9], heightM: 0.1, crownM: 0.4, growth: "medium", spacingM: 0.3, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#6a8a50", blossom: "#c9a0b8", blossomSeason: "summer" }, care: "Plant it in a sunny spot where the soil drains well." },
  { id: "oregano", name: "Oregano", latin: "Origanum vulgare", roles: ["groundcover", "companion"], climates: ["temperate", "mediterranean", "arid"], zones: [5, 9], heightM: 0.5, crownM: 0.5, growth: "medium", spacingM: 0.4, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#6a8f4a", blossom: "#d4b0c8", blossomSeason: "summer" }, care: "Plant it in a sunny spot where the soil drains well." },

  /* ---- orchard: the books' apple, pear, cherry and plum, then the warm-country fruit ---- */
  { id: "apple", name: "Apple", latin: "Malus domestica", roles: ["orchard"], climates: ["cold", "temperate", "mediterranean"], zones: [3, 9], heightM: 7, crownM: 6, growth: "medium", spacingM: 7, needsPartner: true, partnerGroup: "apple", companions: ["comfrey", "chives", "caragana"], bareRoot: true, evergreen: false, colors: { leaf: "#7aa04f", autumn: "#c9893a", blossom: "#f6d9e4", blossomSeason: "spring", fruit: "#c43d2a", fruitSeason: "autumn" }, care: PAIR },
  { id: "pear", name: "Pear", latin: "Pyrus communis", roles: ["orchard"], climates: ["cold", "temperate", "mediterranean"], zones: [4, 9], heightM: 9, crownM: 5, growth: "medium", spacingM: 6, needsPartner: true, partnerGroup: "pear", companions: ["comfrey", "chives", "goumi"], bareRoot: true, evergreen: false, colors: { leaf: "#7aa04f", autumn: "#b8562f", blossom: "#fffaf0", blossomSeason: "spring", fruit: "#c9b458", fruitSeason: "autumn" }, care: PAIR },
  { id: "sour-cherry", name: "Sour cherry", latin: "Prunus cerasus", roles: ["orchard"], climates: ["cold", "temperate"], zones: [4, 7], heightM: 5, crownM: 5, growth: "medium", spacingM: 5, needsPartner: false, companions: ["comfrey", "chives"], bareRoot: true, evergreen: false, colors: { leaf: "#6f9a48", autumn: "#c9893a", blossom: "#fbf1f1", blossomSeason: "spring", fruit: "#a82a30", fruitSeason: "summer" }, care: BARE },
  { id: "sweet-cherry", name: "Sweet cherry", latin: "Prunus avium", roles: ["orchard", "great-tree"], climates: ["temperate", "mediterranean"], zones: [5, 8], heightM: 9, crownM: 7, growth: "medium", spacingM: 8, needsPartner: true, partnerGroup: "sweet-cherry", companions: ["comfrey", "chives"], bareRoot: true, evergreen: false, colors: { leaf: "#6f9a48", autumn: "#c9693a", blossom: "#fbf3f3", blossomSeason: "spring", fruit: "#7a1f2e", fruitSeason: "summer" }, care: PAIR },
  { id: "european-plum", name: "European plum", latin: "Prunus domestica", roles: ["orchard"], climates: ["cold", "temperate"], zones: [5, 8], heightM: 6, crownM: 5, growth: "medium", spacingM: 5, needsPartner: true, partnerGroup: "european-plum", companions: ["comfrey", "chives", "caragana"], bareRoot: true, evergreen: false, colors: { leaf: "#6f9a48", autumn: "#c9893a", blossom: "#fbf6f0", blossomSeason: "spring", fruit: "#5a3a6a", fruitSeason: "summer" }, care: "Bring a different European plum than its neighbor so both can fruit." }, // unsure: a few European plums fruit alone, but most do better with a partner, so a partner is asked for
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
  { id: "pomegranate", name: "Pomegranate", latin: "Punica granatum", roles: ["orchard", "fence-shrub"], climates: ["mediterranean", "arid", "subtropical"], zones: [7, 10], heightM: 4, crownM: 3.5, growth: "medium", spacingM: 4, needsPartner: false, companions: ["rosemary", "lavender", "thyme"], bareRoot: false, evergreen: false, colors: { leaf: "#6f9a48", autumn: "#d9b446", blossom: "#d9482f", blossomSeason: "summer", fruit: "#b8302a", fruitSeason: "autumn" }, care: POT },
  { id: "almond", name: "Almond", latin: "Prunus dulcis", roles: ["orchard"], climates: ["mediterranean", "arid"], zones: [7, 9], heightM: 6, crownM: 6, growth: "fast", spacingM: 6, needsPartner: true, partnerGroup: "almond", companions: ["rosemary", "thyme", "oregano"], bareRoot: true, evergreen: false, colors: { leaf: "#7aa04f", autumn: "#d9b446", blossom: "#f8e6e8", blossomSeason: "winter", fruit: "#a8845a", fruitSeason: "autumn" }, care: PAIR }, // unsure: a few almonds fruit alone, but most need a second variety
  { id: "apricot", name: "Apricot", latin: "Prunus armeniaca", roles: ["orchard"], climates: ["mediterranean", "arid", "temperate"], zones: [5, 8], heightM: 5, crownM: 5, growth: "medium", spacingM: 5, needsPartner: false, companions: ["rosemary", "thyme", "oregano"], bareRoot: true, evergreen: false, colors: { leaf: "#6f9a48", autumn: "#d9a23a", blossom: "#f8e8e4", blossomSeason: "spring", fruit: "#e0963a", fruitSeason: "summer" }, care: BARE },
  { id: "grape", name: "Grape", latin: "Vitis vinifera", roles: ["berry"], climates: ["temperate", "mediterranean", "arid"], zones: [6, 9], heightM: 3, crownM: 3, growth: "fast", spacingM: 2.5, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#6f9a48", autumn: "#c9893a", fruit: "#5a3a6a", fruitSeason: "autumn" }, care: "Keep the roots damp until it is in the ground. It will need a wire or a trellis to climb." },
  { id: "lavender", name: "Lavender", latin: "Lavandula angustifolia", roles: ["companion", "fence-shrub"], climates: ["temperate", "mediterranean", "arid"], zones: [5, 8], heightM: 0.6, crownM: 0.8, growth: "medium", spacingM: 0.6, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#8a9a7a", blossom: "#9b8ab8", blossomSeason: "summer" }, care: "Plant it in a sunny spot where the soil drains well." },
  { id: "rosemary", name: "Rosemary", latin: "Salvia rosmarinus", roles: ["fence-shrub", "companion"], climates: ["mediterranean", "arid"], zones: [8, 10], heightM: 1.5, crownM: 1.5, growth: "medium", spacingM: 1, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#5a7a50", blossom: "#9fb4d0", blossomSeason: "spring" }, care: "Plant it in a sunny spot where the soil drains well, and water it sparingly once it has settled." }, // unsure: some forms are hardy in zone 7 and some only in zone 8; 8 to 10 is the cautious middle
  { id: "black-mulberry", name: "Black mulberry", latin: "Morus nigra", roles: ["orchard", "berry"], climates: ["mediterranean", "arid"], zones: [7, 10], heightM: 10, crownM: 9, growth: "slow", spacingM: 8, needsPartner: false, companions: ["thyme", "oregano"], bareRoot: false, evergreen: false, colors: { leaf: "#5f8a42", autumn: "#d9b446", fruit: "#4a2a3a", fruitSeason: "summer" }, care: POT }, // unsure: zones 5 or 6 to 9 in some lists, 7 to 10 is the cautious middle; white mulberry is left out because it spreads in North America

  /* ---- the subtropics ---- */
  { id: "southern-live-oak", name: "Southern live oak", latin: "Quercus virginiana", roles: ["family-tree", "great-tree"], climates: ["subtropical"], zones: [8, 10], heightM: 18, crownM: 25, growth: "slow", spacingM: 15, needsPartner: false, companions: ["perennial-peanut", "lemongrass"], bareRoot: false, evergreen: true, colors: { leaf: "#3f5a3a" }, care: POT }, // unsure: the crown can reach 30 m or more; 25 m is the cautious middle
  { id: "pecan", name: "Pecan", latin: "Carya illinoinensis", roles: ["great-tree", "family-tree", "orchard"], climates: ["subtropical"], zones: [6, 9], heightM: 25, crownM: 20, growth: "medium", spacingM: 15, needsPartner: true, partnerGroup: "pecan", companions: ["perennial-peanut"], bareRoot: true, evergreen: false, colors: { leaf: "#5f8a42", autumn: "#d9b446", fruit: "#8a6a3a", fruitSeason: "autumn" }, care: "Plant two kinds that flower at different times, so they can pollinate each other. Keep the roots damp until planting." }, // unsure: most lists give zones 5 to 9, but nuts ripen reliably only from zone 6 up, so 6 to 9 is the cautious middle
  { id: "macadamia", name: "Macadamia", latin: "Macadamia integrifolia", roles: ["great-tree", "family-tree", "orchard"], climates: ["subtropical", "tropical"], zones: [9, 11], heightM: 12, crownM: 10, growth: "medium", spacingM: 8, needsPartner: false, companions: ["perennial-peanut", "lemongrass"], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#f0ece0", blossomSeason: "spring", fruit: "#7a5a3a", fruitSeason: "autumn" }, care: POT },
  { id: "avocado", name: "Avocado", latin: "Persea americana", roles: ["orchard", "great-tree"], climates: ["subtropical", "tropical", "mediterranean"], zones: [9, 11], heightM: 10, crownM: 8, growth: "medium", spacingM: 7, needsPartner: true, partnerGroup: "avocado", companions: ["pigeon-pea", "lemongrass"], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#e8e0a8", blossomSeason: "spring", fruit: "#3a4a2a", fruitSeason: "autumn" }, care: "Bring one of each flowering type, called A and B, so both can fruit. Ask the nursery which is which." },
  { id: "orange", name: "Orange", latin: "Citrus sinensis", roles: ["orchard"], climates: ["subtropical", "mediterranean"], zones: [9, 11], heightM: 6, crownM: 5, growth: "medium", spacingM: 5, needsPartner: false, companions: ["lemongrass", "perennial-peanut", "rosemary"], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#fbf6ea", blossomSeason: "spring", fruit: "#e0872a", fruitSeason: "winter" }, care: "Plant it with its soil, high so water drains away. Keep it watered through its first two summers and protect it from frost." },
  { id: "lemon", name: "Lemon", latin: "Citrus limon", roles: ["orchard"], climates: ["subtropical", "mediterranean"], zones: [9, 11], heightM: 4, crownM: 4, growth: "medium", spacingM: 4, needsPartner: false, companions: ["lemongrass", "perennial-peanut", "rosemary"], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#fbf6ea", blossomSeason: "spring", fruit: "#e0c43a", fruitSeason: "winter" }, care: "Plant it with its soil, high so water drains away. Keep it watered through its first two summers and protect it from frost." },
  { id: "loquat", name: "Loquat", latin: "Eriobotrya japonica", roles: ["orchard", "fence-tree"], climates: ["subtropical", "mediterranean"], zones: [8, 10], heightM: 7, crownM: 6, growth: "medium", spacingM: 5, needsPartner: false, companions: ["lemongrass", "perennial-peanut"], bareRoot: false, evergreen: true, colors: { leaf: "#3f6a40", blossom: "#f3ecd8", blossomSeason: "autumn", fruit: "#e0a63a", fruitSeason: "spring" }, care: POT },
  { id: "wax-myrtle", name: "Wax myrtle", latin: "Morella cerifera", roles: ["fence-tree", "fence-shrub", "companion"], climates: ["subtropical"], zones: [7, 10], heightM: 6, crownM: 4, growth: "fast", spacingM: 2.5, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#4a6a45" }, care: "Plant it with its soil and water it well. It feeds the soil around it." },
  { id: "rabbiteye-blueberry", name: "Rabbiteye blueberry", latin: "Vaccinium virgatum", roles: ["berry", "fence-shrub"], climates: ["subtropical"], zones: [7, 9], heightM: 3, crownM: 2.5, growth: "medium", spacingM: 2, needsPartner: true, partnerGroup: "rabbiteye-blueberry", companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#5a8340", autumn: "#b8402f", blossom: "#f5ece8", blossomSeason: "spring", fruit: "#3f4a7a", fruitSeason: "summer" }, care: "It wants acid soil. Bring a different variety than its neighbor so both can fruit." },
  { id: "pigeon-pea", name: "Pigeon pea", latin: "Cajanus cajan", roles: ["fence-shrub", "companion"], climates: ["subtropical", "tropical"], zones: [10, 12], heightM: 3, crownM: 2, growth: "fast", spacingM: 1, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#6a8f4a", blossom: "#e8c43a", blossomSeason: "summer" }, care: "Sow the seeds where they will grow, once the soil is warm. It feeds the soil around it." }, // unsure: a short lived perennial in frost free zones 10 and up, an annual crop elsewhere
  { id: "perennial-peanut", name: "Perennial peanut", latin: "Arachis glabrata", roles: ["groundcover", "companion"], climates: ["subtropical", "tropical"], zones: [9, 11], heightM: 0.3, crownM: 0.6, growth: "medium", spacingM: 0.5, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#5f8a42", blossom: "#e8c43a", blossomSeason: "summer" }, care: "Plant pieces of root or sprigs in damp soil and water until they spread. It feeds the soil." }, // unsure: zones 8b to 11 in some lists; 9 to 11 is the cautious middle
  { id: "sweet-potato", name: "Sweet potato", latin: "Ipomoea batatas", roles: ["groundcover"], climates: ["subtropical", "tropical"], zones: [9, 11], heightM: 0.3, crownM: 1, growth: "fast", spacingM: 0.5, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#5f8a42", blossom: "#c9a0c0", blossomSeason: "summer" }, care: "Plant rooted cuttings of the vine in warm, loose soil and water them in." },
  { id: "lemongrass", name: "Lemongrass", latin: "Cymbopogon citratus", roles: ["companion"], climates: ["subtropical", "tropical"], zones: [10, 12], heightM: 1.2, crownM: 1, growth: "fast", spacingM: 0.8, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#7a9a50" }, care: "Plant a clump with its roots in warm soil. It can be divided later." }, // unsure: some lists say zone 9 with winter cover; 10 to 12 is the cautious middle
  { id: "banana", name: "Banana", latin: "Musa acuminata", roles: ["companion", "orchard"], climates: ["subtropical", "tropical"], zones: [10, 12], heightM: 4, crownM: 3, growth: "fast", spacingM: 3, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#5a8f40", blossom: "#8a3a4a", blossomSeason: "summer", fruit: "#d9c43a", fruitSeason: "summer" }, care: "Plant a young shoot with some roots in rich soil and water it often." }, // unsure: roots survive in zone 9 but fruit needs frost free months
  { id: "papaya", name: "Papaya", latin: "Carica papaya", roles: ["orchard", "berry"], climates: ["subtropical", "tropical"], zones: [10, 12], heightM: 5, crownM: 3, growth: "fast", spacingM: 2.5, needsPartner: false, companions: ["lemongrass"], bareRoot: false, evergreen: true, colors: { leaf: "#5a8f40", blossom: "#f0ecd0", blossomSeason: "summer", fruit: "#e0963a", fruitSeason: "autumn" }, care: "Plant two or three together, since not every seedling fruits. Protect them from frost." },
  { id: "passion-fruit", name: "Passion fruit", latin: "Passiflora edulis", roles: ["berry", "fence-shrub"], climates: ["subtropical", "tropical"], zones: [9, 11], heightM: 4, crownM: 3, growth: "fast", spacingM: 3, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#4f7a40", blossom: "#c9b0d0", blossomSeason: "summer", fruit: "#6a3a5a", fruitSeason: "autumn" }, care: "Plant it by a fence or trellis so it can climb, and water it often." },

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

/** Plants that feed the soil around them (nitrogen fixers), preferred on the windy side and as companions. */
export const NITROGEN_FIXERS = new Set([
  "alder", "italian-alder", "sea-buckthorn", "caragana", "goumi", "wax-myrtle", "pigeon-pea", "gliricidia", "perennial-peanut", "mesquite",
]);

/**
 * The books' own plants first, then the rest. `plantsFor` sorts by the place
 * an id has in its climate's list; anything unlisted follows in library order.
 */
export const CLIMATE_FIRST: Record<Climate, string[]> = {
  cold: [
    "siberian-cedar", "oak", "maple", "linden", "birch",
    "raspberry", "gooseberry", "currant", "lilac", "bird-cherry", "rowan", "alder", "serviceberry", "hawthorn", "hazel", "sea-buckthorn", "caragana", "blueberry",
    "wild-strawberry", "comfrey", "chives", "thyme",
    "apple", "pear", "sour-cherry", "european-plum",
  ],
  temperate: [
    "siberian-cedar", "oak", "elm", "maple", "linden", "birch", "walnut", "cedar-of-lebanon",
    "raspberry", "gooseberry", "currant", "lilac", "rowan", "hawthorn", "bird-cherry", "alder", "italian-alder", "hazel", "serviceberry", "goumi", "sea-buckthorn", "caragana", "blueberry",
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
const PROPER = /^(Siberian|European|Japanese|Italian|Asian|American|English)\b/;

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

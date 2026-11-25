/*
 * STUB with a handful of plants, replaced by lane B with the full library.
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

export const PLANTS: Plant[] = [
  { id: "siberian-cedar", name: "Siberian cedar", latin: "Pinus sibirica", roles: ["family-tree", "great-tree"], climates: ["cold", "temperate"], zones: [1, 6], heightM: 35, crownM: 10, growth: "slow", spacingM: 8, needsPartner: false, companions: [], bareRoot: false, evergreen: true, colors: { leaf: "#2f5236" }, care: "Plant it with its soil. Keep it watered through its first two summers." },
  { id: "oak", name: "Oak", latin: "Quercus robur", roles: ["great-tree", "family-tree"], climates: ["cold", "temperate"], zones: [3, 8], heightM: 30, crownM: 20, growth: "slow", spacingM: 12, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#4f7a3a", autumn: "#a8742e" }, care: "Keep the roots damp until it is in the ground." },
  { id: "birch", name: "Birch", latin: "Betula pendula", roles: ["fence-tree", "great-tree"], climates: ["cold", "temperate"], zones: [2, 7], heightM: 20, crownM: 8, growth: "fast", spacingM: 3, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#6f9440", autumn: "#d9a23a" }, care: "Keep the roots damp until it is in the ground." },
  { id: "apple", name: "Apple", latin: "Malus domestica", roles: ["orchard"], climates: ["cold", "temperate", "mediterranean"], zones: [3, 9], heightM: 7, crownM: 6, growth: "medium", spacingM: 7, needsPartner: true, partnerGroup: "apple", companions: ["comfrey"], bareRoot: true, evergreen: false, colors: { leaf: "#7aa04f", autumn: "#c9893a", blossom: "#f6d9e4", blossomSeason: "spring", fruit: "#c43d2a", fruitSeason: "autumn" }, care: "Bring a different variety than its neighbor so both can fruit." },
  { id: "pear", name: "Pear", latin: "Pyrus communis", roles: ["orchard"], climates: ["cold", "temperate", "mediterranean"], zones: [4, 9], heightM: 9, crownM: 5, growth: "medium", spacingM: 6, needsPartner: true, partnerGroup: "pear", companions: ["comfrey"], bareRoot: true, evergreen: false, colors: { leaf: "#7aa04f", autumn: "#b8562f", blossom: "#fffaf0", blossomSeason: "spring", fruit: "#c9b458", fruitSeason: "autumn" }, care: "Bring a different variety than its neighbor so both can fruit." },
  { id: "lilac", name: "Lilac", latin: "Syringa vulgaris", roles: ["fence-shrub"], climates: ["cold", "temperate"], zones: [3, 7], heightM: 4, crownM: 3, growth: "medium", spacingM: 1.5, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#6f9440", blossom: "#b49ac9", blossomSeason: "spring" }, care: "Keep the roots damp until it is in the ground." },
  { id: "raspberry", name: "Raspberry", latin: "Rubus idaeus", roles: ["fence-shrub", "berry"], climates: ["cold", "temperate"], zones: [3, 8], heightM: 1.8, crownM: 1, growth: "fast", spacingM: 0.6, needsPartner: false, companions: [], bareRoot: true, evergreen: false, colors: { leaf: "#6f9440", fruit: "#8e3b5a", fruitSeason: "summer" }, care: "Bring canes with roots, wrapped damp." },
  { id: "comfrey", name: "Comfrey", latin: "Symphytum officinale", roles: ["companion", "groundcover"], climates: ["cold", "temperate", "mediterranean"], zones: [3, 9], heightM: 1, crownM: 1, growth: "fast", spacingM: 0.6, needsPartner: false, companions: [], bareRoot: false, evergreen: false, colors: { leaf: "#4f7a3a", blossom: "#b49ac9", blossomSeason: "summer" }, care: "A piece of root is enough. It will grow." },
];

const BY_ID = new Map(PLANTS.map((p) => [p.id, p]));
export const plantById = (id: string | undefined): Plant | undefined => (id ? BY_ID.get(id) : undefined);

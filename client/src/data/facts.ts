/*
 * The numbers and years the site repeats, in one place, so pages never drift
 * apart. Each one also appears on /sources with where it comes from.
 * Rye's calls (2026-11-22): Hypha began in 2019; the Blueprint is from 2017;
 * a NeighborGood aims for 144 families; SEEDS experimented with UBI, it did not prove it.
 */

export const FACTS = {
  seedsCitizens: "10,000+",
  moved: "Millions",
  orgsBuilt: "4",
  hyphaStart: "2019",
  blueprintYear: "2017",
  neighborgoodFamilies: "144",
  amoraHectares: "100+",
  amoraTrees: "1,500+",
  amoraForestKept: "90%",
} as const;

export type Source = { claim: string; detail: string; where: string; href?: string };

export const SOURCES: Source[] = [
  {
    claim: `${FACTS.seedsCitizens} SEEDS citizens`,
    detail: "People who joined SEEDS as citizens during my years as co-founder and lead architect.",
    where: "SEEDS",
    href: "https://joinseeds.earth",
  },
  {
    claim: `${FACTS.moved} moved toward regeneration`,
    detail:
      "Funding and rewards that flowed through SEEDS and the regenerative projects it supported. We also experimented with universal basic income and learned a lot.",
    where: "SEEDS",
    href: "https://joinseeds.earth",
  },
  {
    claim: `Hypha, from ${FACTS.hyphaStart}`,
    detail: "Coordination tools for organizations that run without bosses: proposals, roles and consent.",
    where: "Hypha",
    href: "https://hypha.earth",
  },
  {
    claim: `${FACTS.amoraHectares} hectares, ${FACTS.amoraTrees} trees, ${FACTS.amoraForestKept} of the forest kept`,
    detail: "Amora's land in Dominicalito, Costa Rica: protected land, trees planted since 2024, and forest left standing.",
    where: "Amora",
    href: "https://amora.cr",
  },
  {
    claim: "Land projects in the ReGen Civics season",
    detail: "The count on the home page is read live from the current season on the civic game board.",
    where: "ReGen Civics",
    href: "https://regencivics.earth",
  },
  {
    claim: `The NeighborGood Blueprint, ${FACTS.blueprintYear}`,
    detail: `My original vision document for regenerative villages. A NeighborGood aims for ${FACTS.neighborgoodFamilies} families.`,
    where: "The Blueprint",
    href: "/blog/neighbourgood-blueprint",
  },
  {
    claim: "The 60-second expedition",
    detail: "A story, not a study: it shows why a game the whole village plays goes further than one founder carrying everything.",
    where: "This site",
    href: "/#play",
  },
];

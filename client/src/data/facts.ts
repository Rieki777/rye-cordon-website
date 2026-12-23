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

/** What working together costs, in one place: every page prints these. */
export const OFFERS = {
  village: { from: "US$21,000", price: "US$21,000+", length: "3 months" },
  guide: { from: "US$15,000", price: "US$15,000+", length: "1 year" },
} as const;

export type Source = { claim: string; detail: string; where: string; href?: string };

export const SOURCES: Source[] = [
  {
    claim: `${FACTS.seedsCitizens} SEEDS citizens`,
    detail: "People who joined SEEDS as citizens during my years as co-founder and lead architect.",
    where: "My bio",
    href: "/speaking#speaker-kit",
  },
  {
    claim: `${FACTS.moved} of dollars moved toward regeneration`,
    detail:
      "Funding and rewards that flowed through SEEDS and Hypha to regenerative projects and the people doing the work. Hypha alone distributed millions of dollars without ever setting up a bank account or a company. In SEEDS we also experimented with universal basic income and learned a lot.",
    where: "My long bio",
    href: "/speaking#speaker-kit",
  },
  {
    claim: `${FACTS.orgsBuilt} organizations co-founded or built`,
    detail: "The Heart Collaborative, SEEDS, Hypha and ReGen Civics.",
    where: "My story",
    href: "/journey",
  },
  {
    claim: `Hypha, from ${FACTS.hyphaStart}`,
    detail:
      "I named and helped form Hypha DAO: coordination tools for organizations that run without bosses, with proposals, roles and consent. It coordinated hundreds of contributors across dozens of countries.",
    where: "My story",
    href: "/journey#hypha",
  },
  {
    claim: `${FACTS.amoraHectares} hectares, ${FACTS.amoraTrees} trees, ${FACTS.amoraForestKept} of the forest kept`,
    detail: "Amora's land in Dominicalito, Costa Rica: protected land, trees planted since 2024, and forest left standing.",
    where: "Amora",
    href: "https://amora.cr",
  },
  {
    claim: "30+ places and intentional communities",
    detail: "After the Marines: Guatemala, Bali and more than thirty other places, studying permaculture and community organizing.",
    where: "My story",
    href: "/journey#awakening",
  },
  {
    claim: "Building in crypto since 2011",
    detail: "I started building in crypto in 2011, six years before SEEDS.",
    where: "Speaking",
    href: "/speaking",
  },
  {
    claim: "Land projects in ReGen Civics",
    detail: "The count on the home page is read live from the civic game board: the land projects that have joined it.",
    where: "ReGen Civics",
    href: "https://regencivics.earth",
  },
  {
    claim: `The NeighborGood Blueprint, ${FACTS.blueprintYear}`,
    detail: `My original vision document for regenerative villages. A NeighborGood aims for ${FACTS.neighborgoodFamilies} families.`,
    where: "The Blueprint",
    href: "/blog/neighbourgood-blueprint",
  },
];

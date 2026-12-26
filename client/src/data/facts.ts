/*
 * The numbers and years the site repeats, in one place, so pages never drift
 * apart. Each one also appears on /sources with where it comes from.
 * Rye's calls (2026-11-22): Hypha began in 2019; the Blueprint is from 2017;
 * a NeighborGood aims for 144 families; SEEDS experimented with UBI, it did not prove it.
 * And of 2026-12-25: Amora is 266 acres; ReGen Civics had its first season in 2023 and its second in 2026; a village game
 * is paid every month, and the village covers Rye's travel on top of the price.
 */

export const FACTS = {
  /** everyone who joined SEEDS. "Citizen" was one step on the way in, so say people (the counter is on /sources) */
  seedsPeople: "10,000+",
  moved: "Millions",
  orgsBuilt: "4",
  hyphaStart: "2019",
  blueprintYear: "2017",
  neighborgoodFamilies: "144",
  amoraAcres: "266",
  amoraTrees: "1,500+",
  amoraForestKept: "90%",
  civicsSeason1: "2023",
  civicsSeason2: "2026",
} as const;

/** What working together costs, in one place: every page prints these. */
export const OFFERS = {
  village: { from: "US$21,000", price: "US$21,000+", length: "3 months", pay: "paid monthly" },
  guide: { from: "US$15,000", price: "US$15,000+", length: "1 year" },
  couple: { from: "US$33,000", price: "US$33,000", length: "the whole package" },
} as const;

export type Source = { claim: string; detail: string; where: string; href?: string };

export const SOURCES: Source[] = [
  {
    claim: `${FACTS.seedsPeople} people joined SEEDS`,
    detail:
      "Citizens, residents and visitors together: SEEDS's own counter read 10,850 on August 15, 2022. I was co-founder and lead architect.",
    where: "The archived counter",
    // the app's own numbers, as the Internet Archive kept them: 483 + 817 + 9,550. joinseeds.earth can't load them any more
    href: "https://web.archive.org/web/20220815065130/https://app.joinseeds.com/api/passport/v2/user-metrices",
  },
  {
    claim: `${FACTS.moved} of dollars moved toward regeneration`,
    detail:
      "Funding and rewards that flowed through SEEDS and Hypha to regenerative projects and the people doing the work. Hypha alone distributed millions of dollars without ever setting up a bank account or a company. In SEEDS we also experimented with universal basic income and learned a lot.",
    where: "My long bio",
    href: "/speaking#long-bio",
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
    // a number stays on the same line as what it counts
    claim: `${FACTS.amoraAcres}\u00a0acres, ${FACTS.amoraTrees}\u00a0trees, ${FACTS.amoraForestKept}\u00a0of the forest kept`,
    detail: "Amora's land in Dominicalito, Costa Rica: about 108 hectares of protected land, trees planted since 2024, and forest left standing.",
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
    where: "My talk on it",
    href: "/speaking#cryptocurrency",
  },
  {
    claim: `ReGen Civics: Season 1 in ${FACTS.civicsSeason1}, Season 2 in ${FACTS.civicsSeason2}`,
    detail: "The civic game board for land projects. The second season is the one I came back for.",
    where: "My story",
    href: "/journey#return",
  },
  {
    claim: "Land projects in ReGen Civics",
    detail: "The count on the home page is read live from the civic game board: the land projects that have joined it.",
    where: "ReGen Civics",
    href: "https://regencivics.earth",
  },
  {
    claim: `The NeighborGood Blueprint, ${FACTS.blueprintYear}`,
    detail: "My original vision document for regenerative villages.",
    where: "The Blueprint",
    href: "/blog/neighbourgood-blueprint",
  },
  {
    claim: `${FACTS.neighborgoodFamilies} families in a NeighborGood`,
    detail: `The size I aim for. The village in my free book has 130 families, and stops growing at ${FACTS.neighborgoodFamilies}.`,
    where: "The free book",
    href: "/book/neighborgood",
  },
];

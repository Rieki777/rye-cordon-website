/*
 * The writings, without their text: what the Writings, Media and home pages show
 * (title, lead, date, topic, picture, minutes to read). Importing blogPosts.ts for
 * this pulled every post's full text (220 KB) into those pages. server/blogIndex.test.ts
 * holds this list to blogPosts.ts, so a new post that is missing here fails a test.
 */

export type Topic = "regenerative-economics" | "village-design" | "philosophy" | "health";
/** where a piece was first posted ("here" is this site) */
export type Source = "here" | "steemit" | "medium" | "linkedin";

/** the topics, in the order the filter shows them */
export const topics: Record<Topic, { label: string }> = {
  "regenerative-economics": { label: "Economics" },
  philosophy: { label: "Philosophy" },
  "village-design": { label: "Village design" },
  health: { label: "Health and food" },
};

/** a source's name as its owner writes it */
export const sourceName: Record<Source, string> = { here: "multiplayer.earth", steemit: "Steemit", medium: "Medium", linkedin: "LinkedIn" };

export interface BlogIndexEntry {
  slug: string;
  title: string;
  excerpt: string;
  date: string;
  category: Topic;
  source: Source;
  /** who wrote it with Rye */
  with?: string;
  image?: string;
  minutes: number;
}

export const blogIndex: BlogIndexEntry[] = [
  {
    slug: "governance-without-hierarchy",
    title: "Governance Without Hierarchy: What We Learned Building Hypha DAO",
    excerpt: "What worked at Hypha, what we got wrong, and why I've stopped asking how to eliminate hierarchy.",
    date: "2026-02-20",
    category: "regenerative-economics",
    source: "here",
    image: "/images/book/ch6-assembly-decision.webp",
    minutes: 7,
  },
  {
    slug: "designing-crypto-regenerative-lens",
    title: "Designing Crypto Systems with a Regenerative Lens",
    excerpt: "15 years of building in crypto taught me that the technology works fine. The tokenomics are the problem. Here's what regenerative economic design actually looks like.",
    date: "2026-02-20",
    category: "regenerative-economics",
    source: "here",
    image: "/images/book/ch3-game-board.webp",
    minutes: 8,
  },
  {
    slug: "neighbourgood-blueprint",
    title: "Our NeighbourGood: A Blueprint for Co-Creating Societies Designed for the 21st Century and Beyond",
    excerpt: "The original inspiration and blueprint for regenerative village organizing that started it all.",
    date: "2017-07-14",
    category: "village-design",
    source: "steemit",
    image: "/images/covers/owvbnOxfSkHvULCu-960.webp",
    minutes: 2,
  },
  {
    slug: "greatest-gift",
    title: "The Greatest Gift I Could Ever Give: A Gift That Cannot Be Bought Nor Paid For",
    excerpt: "The gift I will give my children will be a space of love on their own piece of mother earth.",
    date: "2017-08-27",
    category: "philosophy",
    source: "steemit",
    image: "/images/covers/izBZwNmUtEdwSoEB-960.webp",
    minutes: 4,
  },
  {
    slug: "overpopulation-myth",
    title: "Overpopulation: A Dangerous Myth: Why Population Growth Is Wonderful News",
    excerpt: "I once believed that human population growth was one of the greatest threats to our species (and others') survival. I now believe the exact opposite!",
    date: "2017-09-08",
    category: "philosophy",
    source: "steemit",
    image: "/images/covers/SSmCNHeHjMfLGrst-960.webp",
    minutes: 6,
  },
  {
    slug: "food-rediscoveries",
    title: "Little-Known Rediscoveries and Thoughts on Food That Continue to Amaze Me",
    excerpt: "Our culture encourages us to look at our world (nature and our food) as if it is a machine, dead and lifeless.",
    date: "2017-06-29",
    category: "health",
    source: "steemit",
    image: "/images/covers/jpujVgHDsYEmLklA-960.webp",
    minutes: 9,
  },
  {
    slug: "lead-with-heart",
    title: "Lead with Heart, Manage with Mind: If You Feel Lost, This May Help",
    excerpt: "I was employing my Mind to the wrong task: Mind is not a leader, Mind is a manager!",
    date: "2017-06-29",
    category: "philosophy",
    source: "steemit",
    image: "/images/covers/vrGAIidDzIkJxQyR-960.webp",
    minutes: 4,
  },
  {
    slug: "onc-new-coin",
    title: "ONC: A New Coin for a New Society: A Solution for UBI, Decentralization, and Ecological Destruction",
    excerpt: "The early vision for what would become SEEDS: a new economic system designed to reward regeneration.",
    date: "2017-08-20",
    category: "regenerative-economics",
    source: "steemit",
    image: "/images/covers/lBVfEEvNJImgWcOX-960.webp",
    minutes: 15,
  },
  {
    slug: "bitcoin-revolution",
    title: "The Bitcoin Revolution and Why We Don't Want It",
    excerpt: "Bitcoin is a revolution and like any revolution (rotation) it’s a revolving from one harmful (to most people and our planet) power structure to another.",
    date: "2020-04-08",
    category: "regenerative-economics",
    source: "medium",
    image: "/images/covers/MCXttAQrXWjbrZwu-960.webp",
    minutes: 1,
  },
  {
    slug: "financing-regenerative-renaissance",
    title: "Financing, Subsidizing, and Rewarding the Regenerative Renaissance",
    excerpt: "We’re setting out to build new financial systems where the people govern how money is spent.",
    date: "2021-02-24",
    category: "regenerative-economics",
    source: "medium",
    image: "/images/covers/ialSUkNZAnOktXHn-960.webp",
    minutes: 14,
  },
  {
    slug: "pledge-global-regeneration",
    with: "Franz Josef Allmayer",
    title: "Join the Pledge for Global Regeneration",
    excerpt: "We can redirect humanity’s collective wealth to more worthy causes, such as regenerating our planet, setting up more resilient local food systems and supporting the myriad of organizations building a Regenerative Civilization.",
    date: "2020-02-23",
    category: "regenerative-economics",
    source: "medium",
    image: "/images/covers/umIbylPmPoShBQOU-960.webp",
    minutes: 37,
  },
  {
    slug: "decentralizing-economies-gratitude",
    title: "Decentralizing Our Economies with Gratitude",
    excerpt: "Money is here to serve humanity, humanity is not here to serve money!",
    date: "2021-06-01",
    category: "regenerative-economics",
    source: "medium",
    image: "/images/covers/ldXWOlcuMHGoFuvA-960.webp",
    minutes: 16,
  },
  {
    slug: "rainbow-seeds",
    title: "Rainbow Seeds V1.0: Combining the Best of Local and Global Currencies for a Regenerative Economy",
    excerpt: "What if we could harness and cultivate all the benefits of a local currency (Rainbow Seeds) and combine them with all the benefits of a global currency (Seeds)?",
    date: "2021-11-02",
    category: "regenerative-economics",
    source: "medium",
    image: "/images/covers/NVgVuYxAxiGeEtXi-960.webp",
    minutes: 22,
  },
  {
    slug: "join-hypha-going-long-on-civilization",
    title: "Join Hypha: Going Long on Civilization",
    excerpt: "Wouldn’t it make sense if our economic systems behaved more like healthy ecosystems?",
    date: "2021-10-21",
    category: "regenerative-economics",
    source: "medium",
    image: "/images/covers/gdGzKcqoQSnYsHDQ-960.webp",
    minutes: 1,
  },
  {
    slug: "worldview-shifted-chestnut-trees",
    title: "My Entire Worldview Just Shifted: Nature's Food Production vs Ours",
    excerpt: "A single tree species in only half the US and taking up no farmland, provided 9-12 TIMES MORE than ALL the food the US currently produces.",
    date: "2023-06-03",
    category: "health",
    source: "linkedin",
    image: "/images/covers/FSFandVbrUOWvLdw-960.webp",
    minutes: 3,
  },
  {
    slug: "biological-capabilities",
    title: "Our Biological Capabilities Beyond What We're Told",
    excerpt: "What biological capacities have we traded for their technological counterparts?",
    date: "2023-11-22",
    category: "health",
    source: "linkedin",
    image: "/images/book/v1-07-play-bear.webp",
    minutes: 3,
  },
  {
    slug: "crowdpooling-money",
    title: "Do We Really Need Money to Co-Create Our Dreams?",
    excerpt: "There's a universe of potential that we unlock when we stop seeking the permission of money to create reality together!",
    date: "2023-11-26",
    category: "regenerative-economics",
    source: "linkedin",
    image: "/images/covers/nWVIiWkbQDKcNZwA-960.webp",
    minutes: 3,
  },
  {
    slug: "capitalism-shelter",
    title: "How Does Capitalism Help Us Build Shelter?",
    excerpt: "Actually we have many, many times more empty homes than homeless... what's going on here...",
    date: "2023-12-10",
    category: "regenerative-economics",
    source: "linkedin",
    image: "/images/covers/KwlhbxEMysoUlOcj-960.webp",
    minutes: 2,
  },
  {
    slug: "parenthood-modern-society",
    title: "Can We Talk About Parenthood in Today's Society?",
    excerpt: "Where is the time for new parents to do the work required to become healthy parents?",
    date: "2024-06-30",
    category: "philosophy",
    source: "linkedin",
    image: "/images/covers/JVctVyrXnsNVvywH-960.webp",
    minutes: 3,
  },
  {
    slug: "schmachtenberger-betterment",
    title: "Daniel Schmachtenberger: A Vision for Betterment",
    excerpt: "By responding to the needs of children we're naturally driven to create a more harmonious, peaceful, abundant, playful, and fun reality.",
    date: "2024-07-17",
    category: "philosophy",
    source: "linkedin",
    image: "/images/covers/UgwJlgcgwKJsJUWZ-960.webp",
    minutes: 2,
  },
  {
    slug: "olympics-cooperation",
    title: "The Olympics: A Mirror for Human Cooperation",
    excerpt: "What might an evolution of the Olympics look like for a culture focused on love, peace, compassion, and collective well-being?",
    date: "2024-07-28",
    category: "philosophy",
    source: "linkedin",
    image: "/images/covers/cBsoHKHdifGPPqMp-960.webp",
    minutes: 2,
  },
  {
    slug: "businesses-myth-individuality",
    title: "All Our Businesses Will Continue to Fail: The Myth of Individuality",
    excerpt: "We are as connected to each other as the cells in our body.",
    date: "2024-08-25",
    category: "regenerative-economics",
    source: "linkedin",
    image: "/images/covers/ZwenuiulUZRUCcvr-960.webp",
    minutes: 3,
  },
  {
    slug: "kins-domain-life-trajectory",
    title: "My Life Trajectory Changed When I Discovered Kin's Domains",
    excerpt: "A \"Kins Domain\" is a 2-4 acre \"Space of Love\" designed by a couple falling in love.",
    date: "2023-12-14",
    category: "village-design",
    source: "linkedin",
    image: "/images/covers/JvbCKVMFTNzsMqmV-960.webp",
    minutes: 4,
  },
];

/** a piece's authors in one line, for the places where Rye's name isn't on the page already */
export const writtenBy = (p: { with?: string }) => `Rye (Rieki) Cordon${p.with ? ` and ${p.with}` : ""}`;

/** newest first; two pieces from the same day keep the order above */
export const newestFirst = [...blogIndex].sort((a, b) => b.date.localeCompare(a.date));

/* What to read after each piece, picked by hand: the first is the large one. */
const NEXT: Record<string, [string, string, string]> = {
  "governance-without-hierarchy": ["decentralizing-economies-gratitude", "olympics-cooperation", "join-hypha-going-long-on-civilization"],
  "designing-crypto-regenerative-lens": ["onc-new-coin", "bitcoin-revolution", "rainbow-seeds"],
  "neighbourgood-blueprint": ["kins-domain-life-trajectory", "capitalism-shelter", "greatest-gift"],
  "greatest-gift": ["kins-domain-life-trajectory", "parenthood-modern-society", "neighbourgood-blueprint"],
  "overpopulation-myth": ["worldview-shifted-chestnut-trees", "neighbourgood-blueprint", "capitalism-shelter"],
  "lead-with-heart": ["greatest-gift", "schmachtenberger-betterment", "biological-capabilities"],
  "food-rediscoveries": ["worldview-shifted-chestnut-trees", "biological-capabilities", "lead-with-heart"],
  "onc-new-coin": ["designing-crypto-regenerative-lens", "crowdpooling-money", "bitcoin-revolution"],
  "bitcoin-revolution": ["designing-crypto-regenerative-lens", "onc-new-coin", "crowdpooling-money"],
  "financing-regenerative-renaissance": ["rainbow-seeds", "pledge-global-regeneration", "crowdpooling-money"],
  "pledge-global-regeneration": ["governance-without-hierarchy", "financing-regenerative-renaissance", "businesses-myth-individuality"],
  "decentralizing-economies-gratitude": ["crowdpooling-money", "financing-regenerative-renaissance", "businesses-myth-individuality"],
  "rainbow-seeds": ["designing-crypto-regenerative-lens", "decentralizing-economies-gratitude", "financing-regenerative-renaissance"],
  "join-hypha-going-long-on-civilization": ["governance-without-hierarchy", "pledge-global-regeneration", "olympics-cooperation"],
  "worldview-shifted-chestnut-trees": ["food-rediscoveries", "overpopulation-myth", "kins-domain-life-trajectory"],
  "biological-capabilities": ["lead-with-heart", "food-rediscoveries", "schmachtenberger-betterment"],
  "crowdpooling-money": ["capitalism-shelter", "decentralizing-economies-gratitude", "governance-without-hierarchy"],
  "capitalism-shelter": ["kins-domain-life-trajectory", "crowdpooling-money", "neighbourgood-blueprint"],
  "parenthood-modern-society": ["greatest-gift", "schmachtenberger-betterment", "lead-with-heart"],
  "schmachtenberger-betterment": ["parenthood-modern-society", "businesses-myth-individuality", "lead-with-heart"],
  "olympics-cooperation": ["governance-without-hierarchy", "schmachtenberger-betterment", "businesses-myth-individuality"],
  "businesses-myth-individuality": ["olympics-cooperation", "crowdpooling-money", "worldview-shifted-chestnut-trees"],
  "kins-domain-life-trajectory": ["neighbourgood-blueprint", "greatest-gift", "parenthood-modern-society"],
};

/** three pieces to read after this one: the hand-picked ones, then the nearest in time */
export function readNext(slug: string): BlogIndexEntry[] {
  const here = blogIndex.find((p) => p.slug === slug);
  const at = here ? Date.parse(here.date) : 0;
  const picked = (NEXT[slug] ?? []).flatMap((s) => blogIndex.filter((p) => p.slug === s));
  const near = blogIndex
    .filter((p) => p.slug !== slug && !picked.includes(p))
    .sort((a, b) => Math.abs(Date.parse(a.date) - at) - Math.abs(Date.parse(b.date) - at));
  return [...picked, ...near].slice(0, 3);
}

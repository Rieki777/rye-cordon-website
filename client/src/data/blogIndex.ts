/*
 * The writings, without their text: what the Media page and the home page show
 * (title, lead, date, picture, minutes to read). Importing blogPosts.ts for this
 * pulled every post's full text (123 KB) into both pages. server/blogIndex.test.ts
 * holds this list to blogPosts.ts, so a new post that is missing here fails a test.
 */

export interface BlogIndexEntry {
  slug: string;
  title: string;
  excerpt: string;
  date: string;
  source: "steemit" | "medium" | "linkedin";
  image?: string;
  minutes: number;
}

export const blogIndex: BlogIndexEntry[] = [
  {
    "slug": "governance-without-hierarchy",
    "title": "Governance Without Hierarchy: What We Learned Building Hypha DAO",
    "excerpt": "Can a group of people scattered across the planet coordinate complex work, allocate real resources, and make binding decisions without anyone being in charge? After years of building Hypha DAO, I can tell you the answer is yes, with some important caveats.",
    "date": "2026-02-20",
    "source": "medium",
    "image": "/images/book/ch6-assembly-decision.webp",
    "minutes": 7
  },
  {
    "slug": "designing-crypto-regenerative-lens",
    "title": "Designing Crypto Systems with a Regenerative Lens",
    "excerpt": "15 years of building in crypto taught me that the technology works fine. The tokenomics are the problem. Here's what regenerative economic design actually looks like.",
    "date": "2026-02-20",
    "source": "medium",
    "image": "/images/covers/WZjCRmDtlnAAJehS-960.webp",
    "minutes": 8
  },
  {
    "slug": "neighbourgood-blueprint",
    "title": "Our NeighbourGood: A Blueprint for Co-Creating Societies Designed for the 21st Century and Beyond",
    "excerpt": "The original inspiration and blueprint for regenerative village organizing that started it all.",
    "date": "2017-06-15",
    "source": "steemit",
    "image": "/images/covers/owvbnOxfSkHvULCu-960.webp",
    "minutes": 2
  },
  {
    "slug": "greatest-gift",
    "title": "The Greatest Gift I Could Ever Give: A Gift That Cannot Be Bought Nor Paid For",
    "excerpt": "A deeply personal reflection on the most valuable things we can offer each other and the world.",
    "date": "2017-08-20",
    "source": "steemit",
    "image": "/images/covers/izBZwNmUtEdwSoEB-960.webp",
    "minutes": 4
  },
  {
    "slug": "overpopulation-myth",
    "title": "Overpopulation: A Dangerous Myth: Why Population Growth Is Wonderful News",
    "excerpt": "Challenging the narrative that there are too many people on Earth, and why more humans means more potential for regeneration.",
    "date": "2017-09-10",
    "source": "steemit",
    "image": "/images/covers/SSmCNHeHjMfLGrst-960.webp",
    "minutes": 6
  },
  {
    "slug": "lead-with-heart",
    "title": "Lead with Heart, Manage with Mind: If You Feel Lost, This May Help",
    "excerpt": "A guide to navigating life's challenges by leading with heart, managing with mind, and knowing with gut.",
    "date": "2017-11-05",
    "source": "steemit",
    "image": "/images/covers/vrGAIidDzIkJxQyR-960.webp",
    "minutes": 4
  },
  {
    "slug": "food-rediscoveries",
    "title": "Little-Known Rediscoveries and Thoughts on Food That Continue to Amaze Me",
    "excerpt": "Exploring the terrain model of health and rediscovering our relationship with food and nature.",
    "date": "2018-01-15",
    "source": "steemit",
    "image": "/images/covers/jpujVgHDsYEmLklA-960.webp",
    "minutes": 7
  },
  {
    "slug": "onc-new-coin",
    "title": "ONC: A New Coin for a New Society: A Solution for UBI, Decentralization, and Ecological Destruction",
    "excerpt": "The early vision for what would become SEEDS: a new economic system designed to reward regeneration.",
    "date": "2018-03-20",
    "source": "steemit",
    "image": "/images/covers/lBVfEEvNJImgWcOX-960.webp",
    "minutes": 7
  },
  {
    "slug": "bitcoin-revolution",
    "title": "The Bitcoin Revolution and Why We Don't Want It",
    "excerpt": "A critical examination of Bitcoin's promise and why we need a different kind of economic revolution.",
    "date": "2019-06-15",
    "source": "medium",
    "image": "/images/covers/MCXttAQrXWjbrZwu-960.webp",
    "minutes": 1
  },
  {
    "slug": "financing-regenerative-renaissance",
    "title": "Financing, Subsidizing, and Rewarding the Regenerative Renaissance",
    "excerpt": "How SEEDS creates a new economic paradigm that finances and rewards regenerative action at every level.",
    "date": "2020-01-10",
    "source": "medium",
    "image": "/images/covers/ialSUkNZAnOktXHn-960.webp",
    "minutes": 7
  },
  {
    "slug": "pledge-global-regeneration",
    "title": "Join the Pledge for Global Regeneration",
    "excerpt": "An invitation to join a global movement pledging to regenerate our planet through economic transformation.",
    "date": "2020-04-22",
    "source": "medium",
    "image": "/images/covers/umIbylPmPoShBQOU-960.webp",
    "minutes": 7
  },
  {
    "slug": "decentralizing-economies-gratitude",
    "title": "Decentralizing Our Economies with Gratitude",
    "excerpt": "How gratitude-based economics can transform our relationship with money and each other.",
    "date": "2020-07-15",
    "source": "medium",
    "image": "/images/covers/ldXWOlcuMHGoFuvA-960.webp",
    "minutes": 7
  },
  {
    "slug": "rainbow-seeds",
    "title": "Rainbow Seeds V1.0: Combining the Best of Local and Global Currencies for a Regenerative Economy",
    "excerpt": "The technical and philosophical framework behind SEEDS' multi-token economic system.",
    "date": "2020-09-01",
    "source": "medium",
    "image": "/images/covers/NVgVuYxAxiGeEtXi-960.webp",
    "minutes": 7
  },
  {
    "slug": "join-hypha-going-long-on-civilization",
    "title": "Join Hypha: Going Long on Civilization",
    "excerpt": "An invitation to join Hypha DAO and invest in the long-term future of human civilization.",
    "date": "2021-03-15",
    "source": "medium",
    "image": "/images/covers/gdGzKcqoQSnYsHDQ-960.webp",
    "minutes": 1
  },
  {
    "slug": "worldview-shifted-chestnut-trees",
    "title": "My Entire Worldview Just Shifted: Nature's Food Production vs Ours",
    "excerpt": "Comparing human-designed food production vs nature's systems. A single tree species in half the US produced 9-12x more food than ALL US agriculture combined.",
    "date": "2023-06-15",
    "source": "linkedin",
    "image": "/images/covers/FSFandVbrUOWvLdw-960.webp",
    "minutes": 3
  },
  {
    "slug": "biological-capabilities",
    "title": "Our Biological Capabilities Beyond What We're Told",
    "excerpt": "Thinking out loud about how our biological capabilities extend far beyond what mainstream narratives suggest.",
    "date": "2024-10-15",
    "source": "linkedin",
    "image": "/images/covers/hywBIKpCuaiPMQUZ-960.webp",
    "minutes": 3
  },
  {
    "slug": "crowdpooling-money",
    "title": "Do We Really Need Money to Co-Create Our Dreams?",
    "excerpt": "Exploring crowdpooling as an alternative to traditional funding models for community projects.",
    "date": "2024-10-20",
    "source": "linkedin",
    "image": "/images/covers/nWVIiWkbQDKcNZwA-960.webp",
    "minutes": 3
  },
  {
    "slug": "capitalism-shelter",
    "title": "How Does Capitalism Help Us Build Shelter?",
    "excerpt": "Questioning how our economic system serves (or fails) our most basic need for shelter.",
    "date": "2024-11-01",
    "source": "linkedin",
    "image": "/images/covers/KwlhbxEMysoUlOcj-960.webp",
    "minutes": 2
  },
  {
    "slug": "parenthood-modern-society",
    "title": "Can We Talk About Parenthood in Today's Society?",
    "excerpt": "A raw reflection on the challenges and beauty of raising children in a system not designed for families.",
    "date": "2024-07-15",
    "source": "linkedin",
    "image": "/images/covers/JVctVyrXnsNVvywH-960.webp",
    "minutes": 4
  },
  {
    "slug": "schmachtenberger-betterment",
    "title": "Daniel Schmachtenberger: A Vision for Betterment",
    "excerpt": "Reflections on Daniel Schmachtenberger's work and its relevance to the regenerative movement.",
    "date": "2024-08-01",
    "source": "linkedin",
    "image": "/images/covers/UgwJlgcgwKJsJUWZ-960.webp",
    "minutes": 3
  },
  {
    "slug": "olympics-cooperation",
    "title": "The Olympics: A Mirror for Human Cooperation",
    "excerpt": "What the Olympics reveal about our capacity for cooperation and collective achievement.",
    "date": "2024-08-10",
    "source": "linkedin",
    "image": "/images/covers/cBsoHKHdifGPPqMp-960.webp",
    "minutes": 2
  },
  {
    "slug": "businesses-myth-individuality",
    "title": "All Our Businesses Will Continue to Fail: The Myth of Individuality",
    "excerpt": "Why the myth of rugged individualism is destroying our businesses and our communities.",
    "date": "2024-09-15",
    "source": "linkedin",
    "image": "/images/covers/ZwenuiulUZRUCcvr-960.webp",
    "minutes": 3
  },
  {
    "slug": "kins-domain-life-trajectory",
    "title": "My Life Trajectory Changed When I Discovered Kin's Domains",
    "excerpt": "How discovering the concept of Kin's Domains transformed my entire life path and vision.",
    "date": "2024-11-05",
    "source": "linkedin",
    "image": "/images/covers/JvbCKVMFTNzsMqmV-960.webp",
    "minutes": 4
  }
];
